import { AuthorizationError, DomainError } from "../core/errors.js";
import { ROLES } from "../security/policy.js";

const TRANSITIONS = Object.freeze({
  draft: Object.freeze(["pending_verification"]),
  pending_verification: Object.freeze(["active", "draft"]),
  active: Object.freeze(["suspended", "closed"]),
  suspended: Object.freeze(["active", "closed"]),
  closed: Object.freeze([])
});
const CONFIG_EDITORS = Object.freeze({
  hospital_identity: Object.freeze(["hospital_admin"]),
  hospital_structure: Object.freeze(["hospital_admin"]),
  nursing_policy: Object.freeze(["hospital_admin", "nursing_superintendent"]),
  roster_policy: Object.freeze(["hospital_admin", "nursing_superintendent"]),
  attendance_policy: Object.freeze(["hospital_admin", "nursing_superintendent"]),
  hr_workflow: Object.freeze(["hospital_admin", "hr_manager"])
});
const CONFIG_FIELDS = Object.freeze({
  hospital_identity: Object.freeze(["legalName", "displayName", "registrationNumber", "address", "contactPhone", "contactEmail", "logoAssetId"]),
  hospital_structure: Object.freeze(["floors", "departments", "wards", "rooms", "beds"]),
  nursing_policy: Object.freeze(["handoverAcknowledgementRequired", "handoverFields", "medicationRiskLevels", "patientAssignmentRules"]),
  roster_policy: Object.freeze(["shifts", "lateAfterDutyStart", "rosterPublicationLeadHours", "maxConsecutiveNightShifts"]),
  attendance_policy: Object.freeze(["checkInWindowMinutes", "checkOutWindowMinutes", "lateGraceMinutes", "approvalRequiredForCorrections"]),
  hr_workflow: Object.freeze(["temporaryIdPrefix", "permanentIdPrefix", "requiredDocuments", "experienceProofRequired", "relievingLetterRequired"])
});

function requireText(value, field) {
  if (typeof value !== "string" || !value.trim()) {
    throw new DomainError("VALIDATION_ERROR", field + " is required");
  }
  return value.trim();
}
function freezeJson(value, depth = 0) {
  if (depth > 12) throw new DomainError("CONFIG_DEPTH_INVALID", "Configuration nesting is too deep");
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return Object.freeze(value.map(item => freezeJson(item, depth + 1)));
  if (typeof value !== "object" || (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) {
    throw new DomainError("CONFIG_VALUE_INVALID", "Configuration must contain JSON-compatible values only");
  }
  const copy = {};
  for (const [key, item] of Object.entries(value)) {
    if (["__proto__", "prototype", "constructor"].includes(key)) {
      throw new DomainError("CONFIG_KEY_INVALID", "Unsafe configuration key");
    }
    copy[key] = freezeJson(item, depth + 1);
  }
  return Object.freeze(copy);
}
function validateConfig(domain, values) {
  if (!values || typeof values !== "object" || Array.isArray(values) ||
      (Object.getPrototypeOf(values) !== Object.prototype && Object.getPrototypeOf(values) !== null)) {
    throw new DomainError("VALIDATION_ERROR", "Configuration values must be a plain object");
  }
  const allowed = CONFIG_FIELDS[domain];
  for (const key of Object.keys(values)) {
    if (!allowed.includes(key)) throw new DomainError("CONFIG_FIELD_INVALID", "Field is not allowed in " + domain + ": " + key);
  }
  if (Object.keys(values).length === 0) throw new DomainError("VALIDATION_ERROR", "At least one configuration field is required");
  return freezeJson(values);
}

export function createTenantControlPlane({ tenantRepository, configurationRepository, audit, clock, actorProvider, unitOfWork }) {
  if (!tenantRepository?.getById || !tenantRepository?.lockById || !tenantRepository?.save ||
      !configurationRepository?.getLatest || !configurationRepository?.lockLatest ||
      !configurationRepository?.save || !audit?.record || !clock?.now ||
      !actorProvider?.getAuthenticatedActor || !unitOfWork?.run) {
    throw new TypeError("Tenant, configuration, audit, clock, trusted actor, and unit-of-work ports are required");
  }

  async function authenticatedActor() {
    const actor = await actorProvider.getAuthenticatedActor();
    if (!actor || typeof actor.id !== "string" || !actor.id.trim() ||
        !["tenant", "platform"].includes(actor.scope)) throw new AuthorizationError("actor.authenticated");
    if (actor.scope === "tenant") {
      if (typeof actor.hospitalId !== "string" || !actor.hospitalId.trim() || !ROLES.includes(actor.role)) {
        throw new AuthorizationError("actor.tenant_membership");
      }
    } else if (actor.kind !== "platform_operator" || actor.role !== undefined ||
        !Array.isArray(actor.capabilities) || actor.capabilities.some(cap => typeof cap !== "string")) {
      throw new AuthorizationError("actor.platform_operator");
    }
    return actor;
  }

  async function transitionTenant({ tenantId, action, reason }) {
    const actor = await authenticatedActor();
    requireText(tenantId, "tenantId");
    const target = action === "submit_verification" ? "pending_verification" :
      action === "verify_activate" ? "active" : action === "suspend" ? "suspended" :
      action === "reactivate" ? "active" : action === "close" ? "closed" : null;
    if (!target) throw new DomainError("INVALID_TENANT_TRANSITION", "Tenant lifecycle transition is not allowed");
    if (action === "submit_verification" && (actor.scope !== "tenant" ||
        actor.hospitalId !== tenantId || actor.role !== "hospital_admin")) {
      throw new AuthorizationError("tenant.verification.submit");
    }
    if (["verify_activate", "suspend", "reactivate", "close"].includes(action) &&
        (actor.scope !== "platform" || !actor.capabilities.includes("tenant.lifecycle." + action))) {
      throw new AuthorizationError("platform.tenant." + action);
    }
    if (["suspend", "reactivate", "close"].includes(action)) requireText(reason, "reason");
    return unitOfWork.run(async () => {
      const tenant = await tenantRepository.lockById(tenantId);
      if (!tenant) throw new DomainError("TENANT_NOT_FOUND", "Hospital tenant not found");
      if (!TRANSITIONS[tenant.status]?.includes(target)) {
        throw new DomainError("INVALID_TENANT_TRANSITION", "Tenant lifecycle transition is not allowed");
      }
      if (action === "close" && tenant.closureRequest?.status !== "approved") {
        throw new DomainError("CLOSURE_APPROVAL_REQUIRED", "Hospital-authorized closure request and platform approval are required");
      }
      if (action === "verify_activate" && tenant.verification?.approved !== true) {
        throw new DomainError("VERIFICATION_REQUIRED", "Hospital verification must be approved before activation");
      }
      const now = clock.now();
      const updated = Object.freeze({
        ...tenant,
        status: target,
        updatedAt: now,
        lifecycleVersion: (tenant.lifecycleVersion ?? 0) + 1,
        lastLifecycleAction: action,
        lastLifecycleReason: reason?.trim() ?? null
      });
      await tenantRepository.save(updated);
      await audit.record({
        tenantId,
        actorId: actor.id,
        action: "tenant." + action,
        targetId: tenantId,
        outcome: "success",
        occurredAt: updated.updatedAt,
        lifecycleVersion: updated.lifecycleVersion
      });
      return updated;
    });
  }

  async function publishConfiguration({ tenantId, domain, values }) {
    const actor = await authenticatedActor();
    requireText(tenantId, "tenantId");
    requireText(domain, "domain");
    const allowedRoles = CONFIG_EDITORS[domain];
    if (!allowedRoles) throw new DomainError("CONFIG_DOMAIN_INVALID", "Unknown tenant configuration domain");
    if (actor.scope !== "tenant" || actor.hospitalId !== tenantId || !allowedRoles.includes(actor.role)) {
      throw new AuthorizationError("tenant.configuration.publish");
    }
    const immutableValues = validateConfig(domain, values);
    return unitOfWork.run(async () => {
      const tenant = await tenantRepository.lockById(tenantId);
      if (!tenant || tenant.status !== "active") throw new AuthorizationError("tenant.active");
      if (actor.role !== "hospital_admin" && tenant.delegations?.[domain] !== true) {
        throw new AuthorizationError("tenant.configuration.delegation." + domain);
      }
      const previous = await configurationRepository.lockLatest(tenantId, domain);
      const version = (previous?.version ?? 0) + 1;
      const now = clock.now();
      const record = Object.freeze({
        tenantId,
        domain,
        version,
        values: immutableValues,
        status: "published",
        effectiveAt: now,
        publishedBy: actor.id,
        previousVersion: previous?.version ?? null
      });
      await configurationRepository.save(record);
      await audit.record({
        tenantId,
        actorId: actor.id,
        action: "tenant.configuration.published",
        targetId: domain,
        outcome: "success",
        occurredAt: record.effectiveAt,
        version
      });
      return record;
    });
  }

  return Object.freeze({ transitionTenant, publishConfiguration });
}
