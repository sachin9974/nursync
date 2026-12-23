import test from "node:test";
import assert from "node:assert/strict";
import { createPluginRegistry } from "../../js/core/plugin-registry.js";
import { createPluginExecutor } from "../../js/core/plugin-executor.js";

function setup(handler = async ({ context, input }) => ({ tenant: context.tenantId, input })) {
  const registry = createPluginRegistry();
  registry.register({
    id: "nursing.handover",
    version: "1.0.0",
    name: "Nursing Handover",
    capabilities: ["handover.read"]
  });
  registry.enable("nursing.handover");
  const tenantChecks = [];
  const executor = createPluginExecutor({
    registry,
    assertTenantScope: async (tenantId, resourceTenantId) => {
      tenantChecks.push([tenantId, resourceTenantId]);
      if (tenantId !== resourceTenantId) throw new Error("Cross-tenant access denied.");
    },
    handlers: { "nursing.handover:handover.read": handler }
  });
  return { executor, tenantChecks };
}

const context = { tenantId: "hospital-a", actorId: "user-1", role: "staff_nurse" };

test("executes only an enabled plugin's declared trusted local handler", async () => {
  const { executor, tenantChecks } = setup();
  const result = await executor.execute({
    pluginId: "nursing.handover",
    capability: "handover.read",
    context,
    input: { wardId: "ward-1" }
  });
  assert.deepEqual(result, { tenant: "hospital-a", input: { wardId: "ward-1" } });
  assert.deepEqual(tenantChecks, [["hospital-a", "hospital-a"]]);
});

test("rejects disabled, missing, and undeclared plugin capabilities", async () => {
  const { executor } = setup();
  await assert.rejects(executor.execute({
    pluginId: "missing.plugin", capability: "handover.read", context
  }), /not registered/);
  await assert.rejects(executor.execute({
    pluginId: "nursing.handover", capability: "handover.write", context
  }), /has not declared capability/);
});

test("blocks cross-tenant execution before calling the handler", async () => {
  let called = false;
  const { executor } = setup(async () => { called = true; });
  await assert.rejects(executor.execute({
    pluginId: "nursing.handover",
    capability: "handover.read",
    context,
    resourceTenantId: "hospital-b"
  }), /Cross-tenant access denied/);
  assert.equal(called, false);
});

test("rejects missing trusted handlers and malformed execution context", async () => {
  const registry = createPluginRegistry();
  registry.register({
    id: "nursing.handover", version: "1.0.0", name: "Handover",
    capabilities: ["handover.read"]
  });
  registry.enable("nursing.handover");
  const executor = createPluginExecutor({
    registry,
    assertTenantScope: async () => {},
    handlers: {}
  });
  await assert.rejects(executor.execute({
    pluginId: "nursing.handover", capability: "handover.read", context
  }), /No trusted local handler/);
  await assert.rejects(executor.execute({
    pluginId: "nursing.handover", capability: "handover.read", context: {}
  }), /Tenant id/);
});

test("requires explicit trusted registry, scope assertion, and handler map", () => {
  assert.throws(() => createPluginExecutor({}), /registry is required/);
  assert.throws(() => createPluginExecutor({
    registry: { get() {} }, handlers: {}
  }), /tenant-scope assertion/);
  assert.throws(() => createPluginExecutor({
    registry: { get() {} }, assertTenantScope() {}, handlers: { bad: true }
  }), /trusted handler/);
});
