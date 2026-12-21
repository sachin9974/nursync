import test from "node:test";
import assert from "node:assert/strict";
import { createControlPlane } from "../../js/core/control-plane.js";

test("requires trusted tenant and flag providers", () => {
  assert.throws(() => createControlPlane(), TypeError);
});

test("returns a minimal immutable active tenant context", async () => {
  const controlPlane = createControlPlane({
    resolveTenantContext: async () => ({ tenantId: "hospital-1", status: "active", plan: "enterprise", email: "private" }),
    resolveFeatureFlags: async () => ({})
  });
  const context = await controlPlane.getTenantContext();
  assert.deepEqual(context, { tenantId: "hospital-1", status: "active", plan: "enterprise" });
  assert.throws(() => { context.tenantId = "hospital-2"; }, TypeError);
});

test("rejects missing, malformed, or inactive tenant contexts", async () => {
  for (const context of [null, {}, { tenantId: "h1", status: "suspended" }]) {
    const controlPlane = createControlPlane({
      resolveTenantContext: async () => context,
      resolveFeatureFlags: async () => ({})
    });
    await assert.rejects(controlPlane.getTenantContext());
  }
});

test("feature flags are tenant scoped and default to disabled", async () => {
  const seen = [];
  const controlPlane = createControlPlane({
    resolveTenantContext: async () => ({ tenantId: "hospital-a", status: "active" }),
    resolveFeatureFlags: async tenantId => {
      seen.push(tenantId);
      return { "dashboard.new-widget": true, "staff.bulk-export": false };
    }
  });
  assert.equal(await controlPlane.isFeatureEnabled("dashboard.new-widget"), true);
  assert.equal(await controlPlane.isFeatureEnabled("staff.bulk-export"), false);
  assert.deepEqual(seen, ["hospital-a", "hospital-a"]);
});

test("missing flag documents and malformed feature keys fail closed", async () => {
  const controlPlane = createControlPlane({
    resolveTenantContext: async () => ({ tenantId: "hospital-a", status: "active" }),
    resolveFeatureFlags: async () => null
  });
  assert.equal(await controlPlane.isFeatureEnabled("feature.beta"), false);
  await assert.rejects(controlPlane.isFeatureEnabled("Bad Key"), TypeError);
});

test("feature flags ignore inherited prototype properties", async () => {
  const inheritedFlags = Object.create({ "feature.inherited": true });
  const controlPlane = createControlPlane({
    resolveTenantContext: async () => ({ tenantId: "hospital-a", status: "active" }),
    resolveFeatureFlags: async () => inheritedFlags
  });
  assert.equal(await controlPlane.isFeatureEnabled("feature.inherited"), false);
});
