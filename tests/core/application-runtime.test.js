import test from "node:test";
import assert from "node:assert/strict";
import { createNurSyncRuntime } from "../../js/application/runtime.js";

const profile = (overrides = {}) => ({
  id: "user-1",
  role: "hr_manager",
  hospital_id: "hospital-1",
  is_active: true,
  ...overrides
});

test("runtime composes client-side architecture primitives for a verified role", async () => {
  const runtime = createNurSyncRuntime({ profile: profile() });
  assert.equal(runtime.policyCatalog.evaluate("dashboard.view", { role: "hr_manager" }), true);
  assert.deepEqual(await runtime.controlPlane.getTenantContext(), {
    tenantId: "hospital-1",
    status: "active",
    plan: "standard"
  });
  assert.equal(runtime.capabilities.durableWorkflows, false);
  assert.equal(runtime.capabilities.fhirR4Exchange, false);
  assert.equal(runtime.capabilities.fhirR4Mapping, true);
  assert.equal(runtime.capabilities.approvedKnowledgeBoundary, true);
  assert.equal(runtime.capabilities.pluginExecutionBoundary, true);
  assert.equal(runtime.policyCatalog.evaluate("attendance.check-in", { role: "staff_nurse" }), true);
  assert.equal(runtime.policyCatalog.evaluate("attendance.review", { role: "super_admin" }), false);
  assert.equal(runtime.pluginRegistry.list().length, 4);
  assert.equal(typeof runtime.pluginExecutor.execute, "function");
  assert.equal(runtime.pluginRegistry.list().every(plugin => plugin.enabled === false), true);
});

test("runtime rejects unknown, inactive, and unverified profiles", () => {
  assert.throws(() => createNurSyncRuntime({ profile: null }), /verified authenticated profile/);
  assert.throws(() => createNurSyncRuntime({ profile: profile({ role: "quality_manager" }) }), /not eligible/);
  assert.throws(() => createNurSyncRuntime({ profile: profile({ is_active: false }) }), /not eligible/);
});

test("Super Admin does not receive a hospital tenant context", async () => {
  const runtime = createNurSyncRuntime({
    profile: profile({ role: "super_admin", hospital_id: null })
  });
  await assert.rejects(runtime.controlPlane.getTenantContext(), /does not have a hospital tenant context/);
});

test("only explicitly approved non-clinical read adapters get circuit breakers", () => {
  const runtime = createNurSyncRuntime({ profile: profile() });
  assert.equal(runtime.getServiceBreaker("directory-read").snapshot().state, "closed");
  assert.throws(() => runtime.getServiceBreaker("clinical-write"), /No resilience adapter/);
});

test("resilience adapter executes only allowlisted reads and records failures", async () => {
  const runtime = createNurSyncRuntime({ profile: profile() });
  assert.equal(await runtime.executeResilientRead("directory-read", async () => "ok"), "ok");
  await assert.rejects(runtime.executeResilientRead("clinical-write", async () => "unsafe"), /allowlisted/);
  const breaker = runtime.getServiceBreaker("reference-data-read");
  for (let i = 0; i < 3; i += 1) {
    await assert.rejects(runtime.executeResilientRead("reference-data-read", async () => { throw new Error("offline"); }));
  }
  assert.equal(breaker.snapshot().state, "open");
});

test("runtime tenant scope guard allows same-tenant and blocks cross-tenant resources", async () => {
  const runtime = createNurSyncRuntime({ profile: profile() });
  assert.equal(await runtime.assertResourceTenant("hospital-1"), true);
  await assert.rejects(runtime.assertResourceTenant("hospital-2"), /Cross-tenant/);
});

test("Super Admin tenant scope guard fails closed", async () => {
  const runtime = createNurSyncRuntime({ profile: profile({ role: "super_admin", hospital_id: null }) });
  await assert.rejects(runtime.assertResourceTenant("hospital-1"), /does not have a hospital tenant context/);
});
