import test from "node:test";
import assert from "node:assert/strict";
import { createTenantAccessGuard } from "../assets/js/security/tenant-access.js";
import { createTenantControlPlane } from "../assets/js/modules/tenant-control-plane.js";

function accessFixture({ memberships = [{ id: "m-1", identityId: "u-1", hospitalId: "h-1", status: "active", roles: ["staff_nurse"] }], tenant = { id: "h-1", status: "active" }, identity = { authenticated: true, subject: "u-1" } } = {}) {
  return createTenantAccessGuard({
    identityProvider: { getAuthenticatedIdentity: async () => identity },
    membershipRepository: { listByIdentity: async () => memberships },
    tenantRepository: { getById: async id => id === tenant.id ? tenant : null }
  });
}

test("tenant context comes from verified identity membership, not client tenant selection", async () => {
  const guard = accessFixture();
  assert.equal((await guard.resolve()).hospitalId, "h-1");
  await assert.rejects(() => guard.assertTenantAccess("h-2"), /Permission denied/);
});

test("one identity with zero or multiple memberships is denied", async () => {
  await assert.rejects(() => accessFixture({ memberships: [] }).resolve(), /exactly one hospital membership/);
  await assert.rejects(() => accessFixture({ memberships: [
    { id: "m-1", identityId: "u-1", hospitalId: "h-1", status: "active" },
    { id: "m-2", identityId: "u-1", hospitalId: "h-2", status: "active" }
  ] }).resolve(), /exactly one hospital membership/);
});

test("inactive, mismatched, or malformed membership and inactive tenant are denied", async () => {
  await assert.rejects(() => accessFixture({ memberships: [
    { id: "m-1", identityId: "u-1", hospitalId: "h-1", status: "revoked" }
  ] }).resolve(), /Permission denied/);
  await assert.rejects(() => accessFixture({ memberships: [
    { id: "m-1", identityId: "somebody-else", hospitalId: "h-1", status: "active" }
  ] }).resolve(), /Permission denied/);
  await assert.rejects(() => accessFixture({ memberships: [
    { id: "m-1", identityId: "u-1", hospitalId: " ", status: "active" }
  ] }).resolve(), /Permission denied/);
  await assert.rejects(() => accessFixture({ memberships: [{ id: "m-1", identityId: "u-1", hospitalId: "h-1", status: "active", roles: ["root_admin"] }] }).resolve(), /Permission denied/);\n  await assert.rejects(() => accessFixture({ memberships: [{ id: "m-1", identityId: "u-1", hospitalId: "h-1", status: "active", roles: ["staff_nurse", "staff_nurse"] }] }).resolve(), /Permission denied/);\n  await assert.rejects(() => accessFixture({ tenant: { id: "h-1", status: "suspended" } }).resolve(), /Permission denied/);
});

test("missing and unauthenticated identities are denied", async () => {
  for (const identity of [null, { authenticated: false, subject: "u-1" }, { authenticated: true, subject: " " }]) {
    const guard = accessFixture({ identity });
    await assert.rejects(() => guard.resolve(), /Permission denied/);
  }
});

function controlPlaneFixture(initialTenant = { id: "h-1", status: "pending_verification", verification: { approved: true } }) {
  const tenants = new Map([[initialTenant.id, initialTenant]]);
  const configs = new Map();
  const audits = [];
  let time = 1000;
  let actor = { id: "platform-1", scope: "platform", kind: "platform_operator", capabilities: ["tenant.lifecycle.verify_activate", "tenant.lifecycle.suspend", "tenant.lifecycle.reactivate", "tenant.lifecycle.close"] };
  const service = createTenantControlPlane({
    tenantRepository: { getById: async id => tenants.get(id) ?? null, save: async tenant => tenants.set(tenant.id, tenant) },
    configurationRepository: {
      getLatest: async (tenantId, domain) => configs.get(tenantId + ":" + domain) ?? null,
      save: async record => configs.set(record.tenantId + ":" + record.domain, record)
    },
    audit: { record: async entry => audits.push(entry) },
    clock: { now: () => ++time },
    actorProvider: { getAuthenticatedActor: async () => actor }
  });
  return { service, tenants, configs, audits, setActor: value => { actor = value; }, failAudit: value => { auditFailure = value; } };
}

test("hospital activation requires approved verification and trusted platform authority", async () => {
  const { service, setActor } = controlPlaneFixture({ id: "h-1", status: "pending_verification", verification: { approved: false } });
  await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "verify_activate" }), /verification must be approved/);
  setActor({ id: "h-1", scope: "tenant", role: "hospital_admin", hospitalId: "h-1" });
  await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "verify_activate" }), /Permission denied/);
});

test("client-supplied actor fields cannot override trusted server actor", async () => {
  const { service, tenants, setActor } = controlPlaneFixture({ id: "h-1", status: "active" });
  setActor({ id: "nurse-1", scope: "tenant", hospitalId: "h-1", role: "staff_nurse" });
  await assert.rejects(() => service.transitionTenant({
    tenantId: "h-1", action: "suspend", reason: "attempt",
    actor: { id: "forged-platform", scope: "platform" }
  }), /Permission denied/);
  assert.equal(tenants.get("h-1").status, "active");
});

test("suspend and reactivate require trusted platform authority and reason, with audit", async () => {
  const { service, tenants, audits } = controlPlaneFixture({ id: "h-1", status: "active", verification: { approved: true } });
  await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "suspend" }), /reason is required/);
  await service.transitionTenant({ tenantId: "h-1", action: "suspend", reason: "verification issue" });
  assert.equal(tenants.get("h-1").status, "suspended");
  await service.transitionTenant({ tenantId: "h-1", action: "reactivate", reason: "issue resolved" });
  assert.equal(tenants.get("h-1").status, "active");
  assert.equal(audits.length, 2);
});

test("tenant configuration is versioned, tenant-scoped and role-scoped", async () => {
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

test("invalid configuration payloads and closed tenants are rejected", async () => {
  const { service, setActor } = controlPlaneFixture({ id: "h-1", status: "active" });
  setActor({ id: "admin-1", role: "hospital_admin", scope: "tenant", hospitalId: "h-1" });
  for (const values of [null, [], "bad"]) {
    await assert.rejects(() => service.publishConfiguration({ tenantId: "h-1", domain: "hospital_structure", values }), /Configuration values must be an object/);
  }
  await assert.rejects(() => service.publishConfiguration({ tenantId: "h-1", domain: "unknown", values: {} }), /Unknown tenant configuration domain/);
  const closed = controlPlaneFixture({ id: "h-1", status: "closed" });
  closed.setActor({ id: "admin-1", role: "hospital_admin", scope: "tenant", hospitalId: "h-1" });
  await assert.rejects(() => closed.service.publishConfiguration({ tenantId: "h-1", domain: "hospital_structure", values: {} }), /Permission denied/);
});

test("closed tenants cannot be reactivated through an invalid transition", async () => {
  const { service } = controlPlaneFixture({ id: "h-1", status: "closed" });
  await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "reactivate", reason: "reopen" }), /transition is not allowed/);
});

test("verification submission is tenant-bound and closure requires approved request", async () => {
  const pending = controlPlaneFixture({ id: "h-1", status: "draft" });
  pending.setActor({ id: "admin-2", scope: "tenant", hospitalId: "h-2" });
  await assert.rejects(() => pending.service.transitionTenant({ tenantId: "h-1", action: "submit_verification" }), /Permission denied/);
  pending.setActor({ id: "admin-1", scope: "tenant", hospitalId: "h-1" });
  await pending.service.transitionTenant({ tenantId: "h-1", action: "submit_verification" });
  assert.equal(pending.tenants.get("h-1").status, "pending_verification");

  const close = controlPlaneFixture({ id: "h-1", status: "active" });
  await assert.rejects(() => close.service.transitionTenant({ tenantId: "h-1", action: "close", reason: "hospital closure" }), /closure request and platform approval are required/);
});

test("malformed or absent trusted actor is denied", async () => {
  const { service, setActor } = controlPlaneFixture({ id: "h-1", status: "active" });
  setActor(null);
  await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "suspend", reason: "test" }), /Permission denied/);
  setActor({ id: " ", scope: "platform", kind: "platform_operator", capabilities: ["tenant.lifecycle.suspend"] });
  await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "suspend", reason: "test" }), /Permission denied/);
});

test("platform scope alone cannot invoke lifecycle actions without designated capability", async () => {
  const { service, setActor, tenants } = controlPlaneFixture({ id: "h-1", status: "active" });
  setActor({ id: "ordinary-platform-session", scope: "platform", kind: "platform_operator", capabilities: [] });
  await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "suspend", reason: "test" }), /Permission denied/);
  assert.equal(tenants.get("h-1").status, "active");
});
test("tenant actor with unknown role or no hospital binding is denied", async () => {
  const { service, setActor } = controlPlaneFixture({ id: "h-1", status: "active" });
  for (const actor of [
    { id: "x", scope: "tenant", hospitalId: "h-1", role: "superuser" },
    { id: "x", scope: "tenant", role: "hospital_admin" },
    { id: "x", scope: "platform", role: "super_admin", capabilities: ["tenant.lifecycle.suspend"] }
  ]) {
    setActor(actor);
    await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "suspend", reason: "test" }), /Permission denied/);
  }
});

test("tenant lifecycle mutation rolls back when its audit write fails", async () => {
  const { service, tenants, failAudit, audits } = controlPlaneFixture({ id: "h-1", status: "active" });
  failAudit(true);
  await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "suspend", reason: "policy breach" }), /audit unavailable/);
  assert.equal(tenants.get("h-1").status, "active");
  assert.equal(audits.length, 0);
});
test("configuration publish rolls back when its audit write fails", async () => {
  const { service, configs, setActor, failAudit, audits } = controlPlaneFixture({ id: "h-1", status: "active" });
  setActor({ id: "admin-1", role: "hospital_admin", scope: "tenant", hospitalId: "h-1" });
  failAudit(true);
  await assert.rejects(() => service.publishConfiguration({ tenantId: "h-1", domain: "hospital_structure", values: { floors: 2 } }), /audit unavailable/);
  assert.equal(configs.size, 0);
  assert.equal(audits.length, 0);
});
