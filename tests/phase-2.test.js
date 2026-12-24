import test from "node:test";
import assert from "node:assert/strict";
import { createTenantAccessGuard } from "../assets/js/security/tenant-access.js";
import { createTenantControlPlane } from "../assets/js/modules/tenant-control-plane.js";

function accessFixture({ memberships = [{ id: "m-1", identityId: "u-1", hospitalId: "h-1", status: "active", roles: ["staff_nurse"] }], tenant = { id: "h-1", status: "active" } } = {}) {
  return createTenantAccessGuard({
    identityProvider: { getAuthenticatedIdentity: async () => ({ authenticated: true, subject: "u-1" }) },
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

test("inactive membership or inactive tenant is denied", async () => {
  await assert.rejects(() => accessFixture({ memberships: [
    { id: "m-1", identityId: "u-1", hospitalId: "h-1", status: "revoked" }
  ] }).resolve(), /Permission denied/);
  await assert.rejects(() => accessFixture({ tenant: { id: "h-1", status: "suspended" } }).resolve(), /Permission denied/);
});

test("unauthenticated identity is denied", async () => {
  const guard = createTenantAccessGuard({
    identityProvider: { getAuthenticatedIdentity: async () => ({ authenticated: false, subject: "u-1" }) },
    membershipRepository: { listByIdentity: async () => [] },
    tenantRepository: { getById: async () => null }
  });
  await assert.rejects(() => guard.resolve(), /Permission denied/);
});

function controlPlaneFixture(initialTenant = { id: "h-1", status: "pending_verification", verification: { approved: true } }) {
  const tenants = new Map([[initialTenant.id, initialTenant]]);
  const configs = new Map();
  const audits = [];
  let time = 1000;
  const service = createTenantControlPlane({
    tenantRepository: { getById: async id => tenants.get(id) ?? null, save: async tenant => tenants.set(tenant.id, tenant) },
    configurationRepository: {
      getLatest: async (tenantId, domain) => configs.get(tenantId + ":" + domain) ?? null,
      save: async record => configs.set(record.tenantId + ":" + record.domain, record)
    },
    audit: { record: async entry => audits.push(entry) },
    clock: { now: () => ++time }
  });
  return { service, tenants, configs, audits };
}

test("hospital activation requires approved verification and platform authority", async () => {
  const { service } = controlPlaneFixture({ id: "h-1", status: "pending_verification", verification: { approved: false } });
  await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "verify_activate", actor: { id: "p-1", scope: "platform" } }), /verification must be approved/);
  await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "verify_activate", actor: { id: "h-1", scope: "tenant" } }), /Permission denied/);
});

test("suspend and reactivate require platform authority and reason, with audit", async () => {
  const { service, tenants, audits } = controlPlaneFixture({ id: "h-1", status: "active", verification: { approved: true } });
  await assert.rejects(() => service.transitionTenant({ tenantId: "h-1", action: "suspend", actor: { id: "p-1", scope: "platform" } }), /reason is required/);
  await service.transitionTenant({ tenantId: "h-1", action: "suspend", actor: { id: "p-1", scope: "platform" }, reason: "verification issue" });
  assert.equal(tenants.get("h-1").status, "suspended");
  await service.transitionTenant({ tenantId: "h-1", action: "reactivate", actor: { id: "p-1", scope: "platform" }, reason: "issue resolved" });
  assert.equal(tenants.get("h-1").status, "active");
  assert.equal(audits.length, 2);
});

test("tenant configuration is versioned, tenant-scoped and role-scoped", async () => {
  const { service, configs, audits } = controlPlaneFixture({ id: "h-1", status: "active" });
  const actor = { id: "admin-1", role: "hospital_admin", scope: "tenant", hospitalId: "h-1" };
  const first = await service.publishConfiguration({ tenantId: "h-1", domain: "hospital_structure", values: { floors: 2 }, actor });
  const second = await service.publishConfiguration({ tenantId: "h-1", domain: "hospital_structure", values: { floors: 3 }, actor });
  assert.equal(first.version, 1);
  assert.equal(second.version, 2);
  assert.equal(second.previousVersion, 1);
  await assert.rejects(() => service.publishConfiguration({
    tenantId: "h-2", domain: "hospital_structure", values: { floors: 1 }, actor
  }), /Permission denied/);
  await assert.rejects(() => service.publishConfiguration({
    tenantId: "h-1", domain: "hospital_structure", values: { floors: 4 },
    actor: { id: "ns-1", role: "nursing_superintendent", scope: "tenant", hospitalId: "h-1" }
  }), /Permission denied/);
  assert.equal(configs.size, 1);
  assert.equal(audits.length, 2);
});

test("closed tenants cannot be reactivated through an invalid transition", async () => {
  const { service } = controlPlaneFixture({ id: "h-1", status: "closed" });
  await assert.rejects(() => service.transitionTenant({
    tenantId: "h-1", action: "reactivate", actor: { id: "p-1", scope: "platform" }, reason: "reopen"
  }), /transition is not allowed/);
});

test("verification submission is tenant-bound and closure requires approved request", async () => {
  const pending = controlPlaneFixture({ id: "h-1", status: "draft" });
  await assert.rejects(() => pending.service.transitionTenant({
    tenantId: "h-1", action: "submit_verification",
    actor: { id: "admin-2", scope: "tenant", hospitalId: "h-2" }
  }), /Permission denied/);
  await pending.service.transitionTenant({
    tenantId: "h-1", action: "submit_verification",
    actor: { id: "admin-1", scope: "tenant", hospitalId: "h-1" }
  });
  assert.equal(pending.tenants.get("h-1").status, "pending_verification");

  const close = controlPlaneFixture({ id: "h-1", status: "active" });
  await assert.rejects(() => close.service.transitionTenant({
    tenantId: "h-1", action: "close",
    actor: { id: "platform-1", scope: "platform" }, reason: "hospital closure"
  }), /closure request and platform approval are required/);
});
