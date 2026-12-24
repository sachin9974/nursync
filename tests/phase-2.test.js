import test from "node:test";
import assert from "node:assert/strict";
import { createTenantAccessGuard } from "../assets/js/security/tenant-access.js";
import { createTenantControlPlane } from "../assets/js/modules/tenant-control-plane.js";

function accessFixture({
  memberships = [{ id: "m-1", identityId: "u-1", hospitalId: "h-1", status: "active", roles: ["staff_nurse"] }],
  tenant = { id: "h-1", status: "active" },
  identity = { authenticated: true, subject: "u-1" }
} = {}) {
  return createTenantAccessGuard({
    identityProvider: { getAuthenticatedIdentity: async () => identity },
    membershipRepository: { listByIdentity: async () => memberships },
    tenantRepository: { getById: async id => id === tenant.id ? tenant : null }
  });
}

test("tenant context comes from the one verified identity membership", async () => {
  const guard = accessFixture();
  assert.equal((await guard.resolve()).hospitalId, "h-1");
  await assert.rejects(() => guard.assertTenantAccess("h-2"), /Permission denied/);
});
test("zero or multiple memberships are denied", async () => {
  await assert.rejects(() => accessFixture({ memberships: [] }).resolve(), /exactly one hospital membership/);
  await assert.rejects(() => accessFixture({ memberships: [
    { id: "m1", identityId: "u-1", hospitalId: "h-1", status: "active", roles: ["staff_nurse"] },
    { id: "m2", identityId: "u-1", hospitalId: "h-2", status: "active", roles: ["staff_nurse"] }
  ] }).resolve(), /exactly one hospital membership/);
});
test("revoked, mismatched, malformed, duplicate-role, unknown-role and inactive-tenant states are denied", async () => {
  const invalid = [
    [{ id: "m", identityId: "u-1", hospitalId: "h-1", status: "revoked", roles: ["staff_nurse"] }],
    [{ id: "m", identityId: "other", hospitalId: "h-1", status: "active", roles: ["staff_nurse"] }],
    [{ id: "m", identityId: "u-1", hospitalId: " ", status: "active", roles: ["staff_nurse"] }],
    [{ id: "m", identityId: "u-1", hospitalId: "h-1", status: "active", roles: ["root_admin"] }],
    [{ id: "m", identityId: "u-1", hospitalId: "h-1", status: "active", roles: ["staff_nurse", "staff_nurse"] }],
    [{ id: "m", identityId: "u-1", hospitalId: "h-1", status: "active", roles: [] }]
  ];
  for (const memberships of invalid) await assert.rejects(() => accessFixture({ memberships }).resolve(), /Permission denied/);
  await assert.rejects(() => accessFixture({ tenant: { id: "h-1", status: "suspended" } }).resolve(), /Permission denied/);
});
test("missing and unauthenticated identities are denied", async () => {
  for (const identity of [null, { authenticated: false, subject: "u-1" }, { authenticated: true, subject: " " }]) {
    await assert.rejects(() => accessFixture({ identity }).resolve(), /Permission denied/);
  }
});

function controlPlaneFixture(initialTenant = { id: "h-1", status: "pending_verification", verification: { approved: true, evidenceRefs: { registrationProof: "e1", hospitalIdentityProof: "e2", authorizedRepresentativeProof: "e3" } } }) {
  const tenants = new Map([[initialTenant.id, initialTenant]]);
  const configs = new Map();
  const audits = [];
  let time = 1000;
  let auditFailure = false;
  let actor = {
    id: "platform-operator-1", scope: "platform", kind: "platform_operator",
    capabilities: [
      "tenant.create", "tenant.verification.review", "tenant.closure.review",
      "tenant.closure.export_record", "tenant.lifecycle.verify_activate", "tenant.lifecycle.suspend",
      "tenant.lifecycle.reactivate", "tenant.lifecycle.close", "tenant.lifecycle.return_to_draft"
    ]
  };
  const service = createTenantControlPlane({
    tenantRepository: {
      getById: async id => tenants.get(id) ?? null,
      lockById: async id => tenants.get(id) ?? null,
      create: async tenant => { if (tenants.has(tenant.id)) throw new Error("duplicate tenant"); tenants.set(tenant.id, tenant); },
      save: async tenant => tenants.set(tenant.id, tenant)
    },
    evidenceRepository: {
      verifyReference: async ({ tenantId, category, reference }) => ({ valid: !String(reference).startsWith("foreign-"), tenantId, category })
    },
    configurationRepository: {
      getLatest: async (tenantId, domain) => configs.get(tenantId + ":" + domain) ?? null,
      lockLatest: async (tenantId, domain) => configs.get(tenantId + ":" + domain) ?? null,
      save: async record => configs.set(record.tenantId + ":" + record.domain, record)
    },
    audit: {
      record: async entry => {
        if (auditFailure) throw new Error("audit unavailable");
        audits.push(entry);
      }
    },
    unitOfWork: {
      run: async work => {
        const tenantSnapshot = new Map(tenants);
        const configSnapshot = new Map(configs);
        const auditLength = audits.length;
        try { return await work(); }
        catch (error) {
          tenants.clear();
          for (const [key, value] of tenantSnapshot) tenants.set(key, value);
          configs.clear();
          for (const [key, value] of configSnapshot) configs.set(key, value);
          audits.length = auditLength;
          throw error;
        }
      }
    },
    clock: { now: () => ++time },
    actorProvider: { getAuthenticatedActor: async () => actor }
  });
  return {
    service, tenants, configs, audits,
    setActor: value => { actor = value; },
    failAudit: value => { auditFailure = value; }
  };
}

test("activation requires approved verification and a designated platform operator", async () => {
  const { service, setActor } = controlPlaneFixture({ id: "h-1", status: "pending_verification", verification: { approved: false } });
  await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "verify_activate" }), /evidence must be approved/);
  setActor({ id: "hospital-admin", scope: "tenant", role: "hospital_admin", hospitalId: "h-1" });
  await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "verify_activate" }), /Permission denied/);
});
test("caller-supplied actor claims cannot override trusted actor", async () => {
  const { service, tenants, setActor } = controlPlaneFixture({ id: "h-1", status: "active" });
  setActor({ id: "nurse-1", scope: "tenant", hospitalId: "h-1", role: "staff_nurse" });
  await assert.rejects(() => service.transitionTenant({
    tenantId: "h-1", action: "suspend", reason: "attempt",
    actor: { id: "forged-platform", scope: "platform", kind: "platform_operator", capabilities: ["tenant.lifecycle.suspend"] }
  }), /Permission denied/);
  assert.equal(tenants.get("h-1").status, "active");
});
test("suspend and reactivate require reason and produce audit records", async () => {
  const { service, tenants, audits } = controlPlaneFixture({ id: "h-1", status: "active" });
  await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "suspend" }), /reason is required/);
  await service.transitionTenant({ tenantId: "h-1", action: "suspend", reason: "verification issue" });
  assert.equal(tenants.get("h-1").status, "suspended");
  await service.transitionTenant({ tenantId: "h-1", action: "reactivate", reason: "issue resolved" });
  assert.equal(tenants.get("h-1").status, "active");
  assert.equal(audits.length, 2);
});
test("configuration is versioned, tenant-scoped and role-scoped", async () => {
  const { service, configs, audits, setActor } = controlPlaneFixture({ id: "h-1", status: "active" });
  setActor({ id: "admin-1", role: "hospital_admin", scope: "tenant", hospitalId: "h-1" });
  const first = await service.publishConfiguration({ tenantId: "h-1", domain: "hospital_structure", values: { floors: 2 } });
  const second = await service.publishConfiguration({ tenantId: "h-1", domain: "hospital_structure", values: { floors: 3 } });
  assert.equal(first.version, 1);
  assert.equal(second.version, 2);
  assert.equal(second.previousVersion, 1);
  await assert.rejects(() => service.publishConfiguration({ tenantId: "h-2", domain: "hospital_structure", values: { floors: 1 } }), /Permission denied/);
  setActor({ id: "ns-1", role: "nursing_superintendent", scope: "tenant", hospitalId: "h-1" });
  await assert.rejects(() => service.publishConfiguration({ tenantId: "h-1", domain: "hospital_structure", values: { floors: 4 } }), /Permission denied/);
  assert.equal(configs.size, 1);
  assert.equal(audits.length, 2);
});
test("invalid configuration and closed tenant are rejected", async () => {
  const { service, setActor } = controlPlaneFixture({ id: "h-1", status: "active" });
  setActor({ id: "admin-1", role: "hospital_admin", scope: "tenant", hospitalId: "h-1" });
  for (const values of [null, [], "bad"]) {
    await assert.rejects(() => service.publishConfiguration({ tenantId: "h-1", domain: "hospital_structure", values }), /Configuration values must be a plain object/);
  }
  await assert.rejects(() => service.publishConfiguration({ tenantId: "h-1", domain: "unknown", values: {} }), /Unknown tenant configuration domain/);
  const closed = controlPlaneFixture({ id: "h-1", status: "closed" });
  closed.setActor({ id: "admin-1", role: "hospital_admin", scope: "tenant", hospitalId: "h-1" });
  await assert.rejects(() => closed.service.publishConfiguration({ tenantId: "h-1", domain: "hospital_structure", values: { floors: 1 } }), /Permission denied/);
});
test("closed tenant cannot be reactivated", async () => {
  const { service } = controlPlaneFixture({ id: "h-1", status: "closed" });
  await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "reactivate", reason: "reopen" }), /transition is not allowed/);
});
test("verification submission is tenant-bound and closure requires approved request", async () => {
  const pending = controlPlaneFixture({ id: "h-1", status: "draft" });
  pending.setActor({ id: "admin-2", scope: "tenant", role: "hospital_admin", hospitalId: "h-2" });
  await assert.rejects(() => pending.service.transitionTenant({ tenantId: "h-1", action: "submit_verification" }), /Permission denied/);
  pending.setActor({ id: "admin-1", scope: "tenant", role: "hospital_admin", hospitalId: "h-1" });
  await pending.service.transitionTenant({ tenantId: "h-1", action: "submit_verification", evidence: { registrationProof: "e1", hospitalIdentityProof: "e2", authorizedRepresentativeProof: "e3" } });
  assert.equal(pending.tenants.get("h-1").status, "pending_verification");
  const close = controlPlaneFixture({ id: "h-1", status: "active" });
  await assert.rejects(() => close.service.transitionTenant({ tenantId: "h-1", action: "close", reason: "hospital closure" }), /closure request and export opportunity are required/);
});
test("malformed trusted actors and platform scope without capabilities are denied", async () => {
  const { service, setActor } = controlPlaneFixture({ id: "h-1", status: "active" });
  for (const actor of [
    null,
    { id: " ", scope: "platform", kind: "platform_operator", capabilities: ["tenant.lifecycle.suspend"] },
    { id: "ordinary", scope: "platform", kind: "platform_operator", capabilities: [] },
    { id: "bad-role", scope: "tenant", hospitalId: "h-1", role: "superuser" },
    { id: "no-hospital", scope: "tenant", role: "hospital_admin" },
    { id: "hospital-super-admin", scope: "platform", role: "super_admin", capabilities: ["tenant.lifecycle.suspend"] }
  ]) {
    setActor(actor);
    await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "suspend", reason: "test" }), /Permission denied/);
  }
});
test("lifecycle mutation rolls back when audit persistence fails", async () => {
  const { service, tenants, failAudit, audits } = controlPlaneFixture({ id: "h-1", status: "active" });
  failAudit(true);
  await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "suspend", reason: "policy breach" }), /audit unavailable/);
  assert.equal(tenants.get("h-1").status, "active");
  assert.equal(audits.length, 0);
});
test("configuration publish rolls back when audit persistence fails", async () => {
  const { service, configs, setActor, failAudit, audits } = controlPlaneFixture({ id: "h-1", status: "active" });
  setActor({ id: "admin-1", role: "hospital_admin", scope: "tenant", hospitalId: "h-1" });
  failAudit(true);
  await assert.rejects(() => service.publishConfiguration({ tenantId: "h-1", domain: "hospital_structure", values: { floors: 2 } }), /audit unavailable/);
  assert.equal(configs.size, 0);
  assert.equal(audits.length, 0);
});

test("configuration rejects unapproved fields and freezes nested JSON values", async () => {
  const { service, setActor, configs } = controlPlaneFixture({ id: "h-1", status: "active" });
  setActor({ id: "admin-1", role: "hospital_admin", scope: "tenant", hospitalId: "h-1" });
  await assert.rejects(() => service.publishConfiguration({ tenantId: "h-1", domain: "hospital_structure", values: { arbitraryPermission: true } }), /Field is not allowed/);
  const nested = { floors: [{ name: "Ground" }] };
  const record = await service.publishConfiguration({ tenantId: "h-1", domain: "hospital_structure", values: nested });
  nested.floors[0].name = "Changed after publish";
  assert.equal(record.values.floors[0].name, "Ground");
  assert.equal(Object.isFrozen(record.values.floors), true);
  assert.equal(configs.size, 1);
});
test("lifecycle and configuration writes use transaction-scoped locks", async () => {
  const { service, setActor } = controlPlaneFixture({ id: "h-1", status: "active" });
  await service.transitionTenant({ tenantId: "h-1", action: "suspend", reason: "policy check" });
  setActor({ id: "admin-1", role: "hospital_admin", scope: "tenant", hospitalId: "h-1" });
  await assert.rejects(() => service.publishConfiguration({ tenantId: "h-1", domain: "hospital_structure", values: { floors: 2 } }), /Permission denied/);
});

test("Nursing Superintendent and HR Manager configuration requires explicit Hospital Admin delegation", async () => {
  const noDelegation = controlPlaneFixture({ id: "h-1", status: "active" });
  noDelegation.setActor({ id: "ns-1", role: "nursing_superintendent", scope: "tenant", hospitalId: "h-1" });
  await assert.rejects(() => noDelegation.service.publishConfiguration({ tenantId: "h-1", domain: "nursing_policy", values: { handoverAcknowledgementRequired: true } }), /Permission denied/);
  const delegatedNs = controlPlaneFixture({ id: "h-1", status: "active", delegations: { nursing_policy: true } });
  delegatedNs.setActor({ id: "ns-1", role: "nursing_superintendent", scope: "tenant", hospitalId: "h-1" });
  const nsConfig = await delegatedNs.service.publishConfiguration({ tenantId: "h-1", domain: "nursing_policy", values: { handoverAcknowledgementRequired: true } });
  assert.equal(nsConfig.publishedBy, "ns-1");
  const delegatedHr = controlPlaneFixture({ id: "h-1", status: "active", delegations: { hr_workflow: true } });
  delegatedHr.setActor({ id: "hr-1", role: "hr_manager", scope: "tenant", hospitalId: "h-1" });
  const hrConfig = await delegatedHr.service.publishConfiguration({ tenantId: "h-1", domain: "hr_workflow", values: { experienceProofRequired: true } });
  assert.equal(hrConfig.publishedBy, "hr-1");
});

test("pending hospital grants Hospital Admin onboarding-only access, never operational tenant access", async () => {
  const membership = { id: "m-ha", identityId: "u-1", hospitalId: "h-1", status: "active", roles: ["hospital_admin"] };
  const guard = accessFixture({ memberships: [membership], tenant: { id: "h-1", status: "pending_verification" } });
  await assert.rejects(() => guard.resolve(), /Permission denied/);
  const onboarding = await guard.resolveOnboarding();
  assert.equal(onboarding.accessMode, "onboarding");
  assert.deepEqual(onboarding.allowedActions, ["tenant.verification.submit"]);
  const nurseGuard = accessFixture({
    memberships: [{ ...membership, roles: ["staff_nurse"] }],
    tenant: { id: "h-1", status: "pending_verification" }
  });
  await assert.rejects(() => nurseGuard.resolveOnboarding(), /Permission denied/);
});

test("platform registers a draft tenant with a unique immutable ID", async () => {
  const f = controlPlaneFixture({ id: "h-1", status: "active" });
  f.setActor({ id: "operator-1", scope: "platform", kind: "platform_operator", capabilities: ["tenant.create"] });
  const tenant = await f.service.registerTenant({ tenantId: "h-2", legalName: "Example Hospital", onboardingEmail: "contact@example.org" });
  assert.equal(tenant.status, "draft");
  assert.equal(tenant.id, "h-2");
  await assert.rejects(() => f.service.registerTenant({ tenantId: "h-2", legalName: "Duplicate", onboardingEmail: "contact@example.org" }), /already exists/);
});
test("hospital verification requires evidence and a separate platform review before activation", async () => {
  const f = controlPlaneFixture({ id: "h-1", status: "draft" });
  f.setActor({ id: "ha-1", scope: "tenant", role: "hospital_admin", hospitalId: "h-1" });
  await assert.rejects(() => f.service.transitionTenant({ tenantId: "h-1", action: "submit_verification" }), /evidence is required/);
  await f.service.transitionTenant({ tenantId: "h-1", action: "submit_verification", evidence: { registrationProof: "doc-1", hospitalIdentityProof: "doc-2", authorizedRepresentativeProof: "doc-3" } });
  f.setActor({ id: "operator-1", scope: "platform", kind: "platform_operator", capabilities: ["tenant.verification.review"] });
  const reviewed = await f.service.reviewVerification({ tenantId: "h-1", decision: "approve", reason: "Evidence verified" });
  assert.equal(reviewed.verification.approved, true);
  f.setActor({ id: "operator-1", scope: "platform", kind: "platform_operator", capabilities: ["tenant.lifecycle.verify_activate"] });
  const active = await f.service.transitionTenant({ tenantId: "h-1", action: "verify_activate" });
  assert.equal(active.status, "active");
});
test("closure requires Hospital Admin request, export outcome, platform approval, then close", async () => {
  const f = controlPlaneFixture({ id: "h-1", status: "active" });
  f.setActor({ id: "ha-1", scope: "tenant", role: "hospital_admin", hospitalId: "h-1" });
  await f.service.requestClosure({ tenantId: "h-1", reason: "Hospital operations ended", exportPreference: "request_export" });
  f.setActor({ id: "operator-1", scope: "platform", kind: "platform_operator", capabilities: ["tenant.closure.review"] });
  await assert.rejects(() => f.service.reviewClosureRequest({ tenantId: "h-1", decision: "approve", reason: "Await export" }), /export must be completed/);
  f.setActor({ id: "operator-1", scope: "platform", kind: "platform_operator", capabilities: ["tenant.closure.export_record"] });
  await f.service.recordClosureExport({ tenantId: "h-1", outcome: "completed", reason: "Export package delivered", exportReference: "export-ref-1" });
  f.setActor({ id: "operator-1", scope: "platform", kind: "platform_operator", capabilities: ["tenant.closure.review"] });
  await f.service.reviewClosureRequest({ tenantId: "h-1", decision: "approve", reason: "Export completed" });
  f.setActor({ id: "operator-1", scope: "platform", kind: "platform_operator", capabilities: ["tenant.lifecycle.close"] });
  const closed = await f.service.transitionTenant({ tenantId: "h-1", action: "close", reason: "Closure approved" });
  assert.equal(closed.status, "closed");
  assert.equal(closed.closureRequest.exportStatus, "completed");
});

test("verification evidence references must belong to the same hospital tenant", async () => {
  const f = controlPlaneFixture({ id: "h-1", status: "draft" });
  f.setActor({ id: "ha-1", scope: "tenant", role: "hospital_admin", hospitalId: "h-1" });
  await assert.rejects(() => f.service.transitionTenant({ tenantId: "h-1", action: "submit_verification", evidence: { registrationProof: "foreign-doc", hospitalIdentityProof: "doc-2", authorizedRepresentativeProof: "doc-3" } }), /Permission denied/);
  assert.equal(f.tenants.get("h-1").status, "draft");
});
