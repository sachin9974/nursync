import test from "node:test";
import assert from "node:assert/strict";
import { createModuleCatalog } from "../../js/application/module-catalog.js";
import { createNurSyncRuntime } from "../../js/application/runtime.js";
import { ROLES } from "../../assets/js/security/policy.js";
import { APPROVED_NURSYNC_ROLES } from "../../js/application/use-cases/auth-workflows.js";

test("application runtime exposes all twelve validated architecture modules", () => {
  const catalog = createModuleCatalog();
  assert.equal(catalog.list().length, 12);
  assert.equal(catalog.get("patient-management").owner, "hospital_admin");
  assert.equal(catalog.get("nursing-handover").dependencies.includes("patient-management"), true);
  assert.equal(catalog.has("missing-module"), false);
});

test("module catalog rejects duplicate, unknown and cyclic dependencies", () => {
  const valid = createModuleCatalog().list();
  assert.throws(() => createModuleCatalog([...valid, valid[0]]), /exactly twelve|duplicate/i);
  const unknown = valid.map((item, i) => i === 0 ? { ...item, dependencies: ["missing"] } : item);
  assert.throws(() => createModuleCatalog(unknown), /Unknown/);
  const cyclic = valid.map(item => item.id === "identity-membership"
    ? { ...item, dependencies: ["patient-management"] } : item);
  assert.throws(() => createModuleCatalog(cyclic), /Circular/);
});

test("verified role runtime includes module catalog without granting Super Admin tenant context", async () => {
  const runtime = createNurSyncRuntime({
    profile: { role: "hospital_admin", hospital_id: "hospital-1", is_active: true }
  });
  assert.equal(runtime.moduleCatalog.list().length, 12);
  assert.equal(typeof runtime.moduleCatalog.foundation.createTenantControlPlane, "function");
  assert.equal(typeof runtime.moduleCatalog.foundation.createTenantInvitationService, "function");
  assert.equal(runtime.capabilities.moduleCatalog, true);
  assert.deepEqual(ROLES, APPROVED_NURSYNC_ROLES);
  const superAdminRuntime = createNurSyncRuntime({
    profile: { role: "super_admin", hospital_id: null, is_active: true }
  });
  await assert.rejects(superAdminRuntime.controlPlane.getTenantContext(), /hospital tenant context/);
});
