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
const REQUIRED_EVIDENCE = Object.freeze(["registrationProof", "hospitalIdentityProof", "authorizedRepresentativeProof"]);

function requireText(value, field) {
  if (typeof value !== "string" || !value.trim()) throw new DomainError("VALIDATION_ERROR", field + " is required");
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
    if (["__proto__", "prototype", "constructor"].includes(key)) throw new DomainError("CONFIG_KEY_INVALID", "Unsafe configuration key");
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
function validateEvidence(evidence) {
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) {
    throw new DomainError("VERIFICATION_EVIDENCE_REQUIRED", "Hospital verification evidence is required");
  }
  const refs = {};
  for (const key of REQUIRED_EVIDENCE) refs[key] = requireText(evidence[key], "evidence." + key);
  return Object.freeze(refs);
}
function requirePlatformCapability(actor, capability) {
  if (actor.scope !== "platform" || actor.kind !== "platform_operator" ||
      actor.role !== undefined || !actor.capabilities.includes(capability)) {
    throw new AuthorizationError("platform." + capability);
  }
}

export function createTenantControlPlane({ tenantRepository, configurationRepository, evidenceRepository, audit, clock, actorProvider, unitOfWork }) {
  if (!tenantRepository?.getById || !tenantRepository?.lockById || !tenantRepository?.create || !tenantRepository?.save ||
      !configurationRepository?.getLatest || !configurationRepository?.lockLatest || !configurationRepository?.save || !evidenceRepository?.verifyReference ||
      !audit?.record || !clock?.now || !actorProvider?.getAuthenticatedActor || !unitOfWork?.run) {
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

  async function registerTenant({ tenantId, legalName, onboardingEmail }) {
    const actor = await authenticatedActor();
    requirePlatformCapability(actor, "tenant.create");
    const id = requireText(tenantId, "tenantId");
    const name = requireText(legalName, "legalName");
    const email = requireText(onboardingEmail, "onboardingEmail").toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new DomainError("EMAIL_INVALID", "A valid onboarding email is required");
    return unitOfWork.run(async () => {
      if (await tenantRepository.getById(id)) throw new DomainError("TENANT_ALREADY_EXISTS", "Tenant ID already exists");
      const now = clock.now();
      const tenant = Object.freeze({
        id, legalName: name, onboardingEmail: email, status: "draft",
        createdAt: now, updatedAt: now, lifecycleVersion: 0,
        verification: null, closureRequest: null, delegations: Object.freeze({})
      });
      await tenantRepository.create(tenant);
      await audit.record({ tenantId: id, actorId: actor.id, action: "tenant.created", targetId: id, outcome: "success", occurredAt: now });
      return tenant;
    });
  }

  async function transitionTenant({ tenantId, action, reason, evidence }) {
    const actor = await authenticatedActor();
    requireText(tenantId, "tenantId");
    const target = action === "submit_verification" ? "pending_verification" :
      action === "verify_activate" ? "active" : action === "suspend" ? "suspended" :
      action === "reactivate" ? "active" : action === "close" ? "closed" :
      action === "return_to_draft" ? "draft" : null;
    if (!target) throw new DomainError("INVALID_TENANT_TRANSITION", "Tenant lifecycle transition is not allowed");
    if (action === "submit_verification" && (actor.scope !== "tenant" ||
        actor.hospitalId !== tenantId || actor.role !== "hospital_admin")) {
      throw new AuthorizationError("tenant.verification.submit");
    }
    if (action !== "submit_verification") {
      requirePlatformCapability(actor, "tenant.lifecycle." + action);
    }
    if (["suspend", "reactivate", "close", "return_to_draft"].includes(action)) requireText(reason, "reason");
    const evidenceRefs = action === "submit_verification" ? validateEvidence(evidence) : null;
    return unitOfWork.run(async () => {
      const tenant = await tenantRepository.lockById(tenantId);
      if (!tenant) throw new DomainError("TENANT_NOT_FOUND", "Hospital tenant not found");
      if (!TRANSITIONS[tenant.status]?.includes(target)) {
        throw new DomainError("INVALID_TENANT_TRANSITION", "Tenant lifecycle transition is not allowed");
      }
      if (action === "close" && (tenant.closureRequest?.status !== "approved" ||
          !["completed", "declined"].includes(tenant.closureRequest?.exportStatus))) {
        throw new DomainError("CLOSURE_APPROVAL_REQUIRED", "Approved closure request and export opportunity are required");
      }
      if (action === "verify_activate" && (tenant.verification?.approved !== true ||
          REQUIRED_EVIDENCE.some(key => !tenant.verification?.evidenceRefs?.[key]))) {
        throw new DomainError("VERIFICATION_REQUIRED", "Complete evidence must be approved before activation");
      }
      if (action === "submit_verification") {
        for (const [category, reference] of Object.entries(evidenceRefs)) {
          const verified = await evidenceRepository.verifyReference({ tenantId, actorId: actor.id, category, reference });
          if (!verified || verified.valid !== true || verified.tenantId !== tenantId || verified.category !== category) {
            throw new AuthorizationError("tenant.verification.evidence." + category);
          }
        }
      }
      const now = clock.now();
      const updated = Object.freeze({
        ...tenant,
        status: target,
        verification: action === "submit_verification" ? Object.freeze({
          status: "submitted", approved: false, evidenceRefs,
          submittedBy: actor.id, submittedAt: now, reviewedBy: null, reviewedAt: null, reviewReason: null
        }) : tenant.verification,
        updatedAt: now,
        lifecycleVersion: (tenant.lifecycleVersion ?? 0) + 1,
        lastLifecycleAction: action,
        lastLifecycleReason: reason?.trim() ?? null
      });
      await tenantRepository.save(updated);
      await audit.record({
        tenantId, actorId: actor.id, action: "tenant." + action,
        targetId: tenantId, outcome: "success", occurredAt: now,
        lifecycleVersion: updated.lifecycleVersion
      });
      return updated;
    });
  }

  async function reviewVerification({ tenantId, decision, reason }) {
    const actor = await authenticatedActor();
    requirePlatformCapability(actor, "tenant.verification.review");
    if (!["approve", "reject"].includes(decision)) throw new DomainError("VERIFICATION_DECISION_INVALID", "Decision must be approve or reject");
    const reviewReason = requireText(reason, "reason");
    return unitOfWork.run(async () => {
      const tenant = await tenantRepository.lockById(requireText(tenantId, "tenantId"));
      if (!tenant || tenant.status !== "pending_verification" || tenant.verification?.status !== "submitted") {
        throw new DomainError("VERIFICATION_NOT_PENDING", "Hospital verification is not pending review");
      }
      if (decision === "approve" && REQUIRED_EVIDENCE.some(key => !tenant.verification?.evidenceRefs?.[key])) {
        throw new DomainError("VERIFICATION_EVIDENCE_REQUIRED", "All required evidence must be present before approval");
      }
      const now = clock.now();
      const verification = Object.freeze({
        ...tenant.verification, status: decision === "approve" ? "approved" : "rejected",
        approved: decision === "approve", reviewedBy: actor.id, reviewedAt: now, reviewReason
      });
      const updated = Object.freeze({ ...tenant, verification, updatedAt: now, lifecycleVersion: tenant.lifecycleVersion + 1 });
      await tenantRepository.save(updated);
      await audit.record({ tenantId: tenant.id, actorId: actor.id, action: "tenant.verification." + decision, targetId: tenant.id, outcome: "success", occurredAt: now });
      return updated;
    });
  }

  async function requestClosure({ tenantId, reason, exportPreference }) {
    const actor = await authenticatedActor();
    const id = requireText(tenantId, "tenantId");
    if (actor.scope !== "tenant" || actor.role !== "hospital_admin" || actor.hospitalId !== id) {
      throw new AuthorizationError("tenant.closure.request");
    }
    if (!["request_export", "decline_export"].includes(exportPreference)) {
      throw new DomainError("CLOSURE_EXPORT_PREFERENCE_REQUIRED", "Choose whether to request an export or decline it");
    }
    const requestReason = requireText(reason, "reason");
    return unitOfWork.run(async () => {
      const tenant = await tenantRepository.lockById(id);
      if (!tenant || !["active", "suspended"].includes(tenant.status)) {
        throw new DomainError("CLOSURE_NOT_ALLOWED", "Closure request is not allowed for this tenant state");
      }
      if (tenant.closureRequest?.status === "pending" || tenant.closureRequest?.status === "approved") {
        throw new DomainError("CLOSURE_ALREADY_PENDING", "A closure request is already pending or approved");
      }
      const now = clock.now();
      const closureRequest = Object.freeze({
        id: "closure-" + id + "-" + now, status: "pending", reason: requestReason,
        requestedBy: actor.id, requestedAt: now,
        exportPreference, exportStatus: exportPreference === "decline_export" ? "declined" : "requested",
        reviewedBy: null, reviewedAt: null, reviewReason: null
      });
      const updated = Object.freeze({ ...tenant, closureRequest, updatedAt: now, lifecycleVersion: tenant.lifecycleVersion + 1 });
      await tenantRepository.save(updated);
      await audit.record({ tenantId: id, actorId: actor.id, action: "tenant.closure.requested", targetId: closureRequest.id, outcome: "success", occurredAt: now });
      return updated;
    });
  }

  async function recordClosureExport({ tenantId, outcome, reason, exportReference }) {
    const actor = await authenticatedActor();
    requirePlatformCapability(actor, "tenant.closure.export_record");
    if (!["completed", "declined"].includes(outcome)) throw new DomainError("CLOSURE_EXPORT_OUTCOME_INVALID", "Export outcome must be completed or declined");
    const recordReason = requireText(reason, "reason");
    return unitOfWork.run(async () => {
      const tenant = await tenantRepository.lockById(requireText(tenantId, "tenantId"));
      if (!tenant || tenant.closureRequest?.status !== "pending" || tenant.closureRequest?.exportPreference !== "request_export") {
        throw new DomainError("CLOSURE_EXPORT_NOT_PENDING", "No export request is awaiting completion");
      }
      const now = clock.now();
      const closureRequest = Object.freeze({
        ...tenant.closureRequest, exportStatus: outcome,
        exportReference: outcome === "completed" ? requireText(exportReference, "exportReference") : null,
        exportRecordedBy: actor.id, exportRecordedAt: now, exportReason: recordReason
      });
      const updated = Object.freeze({ ...tenant, closureRequest, updatedAt: now, lifecycleVersion: tenant.lifecycleVersion + 1 });
      await tenantRepository.save(updated);
      await audit.record({ tenantId: tenant.id, actorId: actor.id, action: "tenant.closure.export_" + outcome, targetId: closureRequest.id, outcome: "success", occurredAt: now });
      return updated;
    });
  }

  async function reviewClosureRequest({ tenantId, decision, reason }) {
    const actor = await authenticatedActor();
    requirePlatformCapability(actor, "tenant.closure.review");
    if (!["approve", "reject"].includes(decision)) throw new DomainError("CLOSURE_DECISION_INVALID", "Decision must be approve or reject");
    const reviewReason = requireText(reason, "reason");
    return unitOfWork.run(async () => {
      const tenant = await tenantRepository.lockById(requireText(tenantId, "tenantId"));
      if (!tenant || tenant.closureRequest?.status !== "pending") {
        throw new DomainError("CLOSURE_NOT_PENDING", "Hospital closure request is not pending");
      }
      if (decision === "approve" && !["completed", "declined"].includes(tenant.closureRequest.exportStatus)) {
        throw new DomainError("CLOSURE_EXPORT_REQUIRED", "Requested export must be completed or explicitly declined before closure approval");
      }
      const now = clock.now();
      const closureRequest = Object.freeze({
        ...tenant.closureRequest, status: decision === "approve" ? "approved" : "rejected",
        reviewedBy: actor.id, reviewedAt: now, reviewReason
      });
      const updated = Object.freeze({ ...tenant, closureRequest, updatedAt: now, lifecycleVersion: tenant.lifecycleVersion + 1 });
      await tenantRepository.save(updated);
      await audit.record({ tenantId: tenant.id, actorId: actor.id, action: "tenant.closure." + decision, targetId: closureRequest.id, outcome: "success", occurredAt: now });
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
        tenantId, domain, version, values: immutableValues,
        status: "published", effectiveAt: now, publishedBy: actor.id,
        previousVersion: previous?.version ?? null
      });
      await configurationRepository.save(record);
      await audit.record({
        tenantId, actorId: actor.id, action: "tenant.configuration.published",
        targetId: domain, outcome: "success", occurredAt: record.effectiveAt, version
      });
      return record;
    });
  }

  return Object.freeze({
    registerTenant, transitionTenant, reviewVerification, requestClosure,
    recordClosureExport, reviewClosureRequest, publishConfiguration
  });
}
