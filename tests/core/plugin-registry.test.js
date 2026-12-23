import test from "node:test";
import assert from "node:assert/strict";
import { createPluginRegistry } from "../../js/core/plugin-registry.js";

const definition = (overrides = {}) => ({
  id: "nursing.handover",
  version: "1.0.0",
  name: "Nursing Handover",
  description: "Nursing-only handover workspace.",
  capabilities: ["handover.read", "handover.acknowledge"],
  ...overrides
});

test("registers metadata without enabling or executing plugin code", () => {
  const registry = createPluginRegistry();
  const plugin = registry.register(definition());
  assert.equal(plugin.enabled, false);
  assert.deepEqual(plugin.capabilities, ["handover.read", "handover.acknowledge"]);
  assert.equal(registry.get(plugin.id).name, "Nursing Handover");
});

test("rejects duplicate ids and invalid definitions", () => {
  const registry = createPluginRegistry();
  registry.register(definition());
  assert.throws(() => registry.register(definition()), /already registered/);
  assert.throws(() => registry.register(definition({ id: "Bad ID" })), /format/);
  assert.throws(() => registry.register(definition({ version: "latest" })), /semantic version/);
  assert.throws(() => registry.register(null), TypeError);
});

test("requires dependencies to exist and be enabled before enabling", () => {
  const registry = createPluginRegistry();
  registry.register(definition({ id: "core.identity" }));
  registry.register(definition({ id: "nursing.handover", dependencies: ["core.identity"] }));
  assert.throws(() => registry.enable("nursing.handover"), /Enable dependencies first/);
  registry.enable("core.identity");
  assert.equal(registry.enable("nursing.handover").enabled, true);
});

test("prevents disabling a dependency while an enabled dependent exists", () => {
  const registry = createPluginRegistry();
  registry.register(definition({ id: "core.identity" }));
  registry.register(definition({ id: "nursing.handover", dependencies: ["core.identity"] }));
  registry.enable("core.identity");
  registry.enable("nursing.handover");
  assert.throws(() => registry.disable("core.identity"), /Disable dependent plugins first/);
  registry.disable("nursing.handover");
  assert.equal(registry.disable("core.identity"), true);
});

test("prevents unregistering enabled or depended-on plugins", () => {
  const registry = createPluginRegistry();
  registry.register(definition({ id: "core.identity" }));
  registry.register(definition({ id: "nursing.handover", dependencies: ["core.identity"] }));
  assert.throws(() => registry.unregister("core.identity"), /plugins depend on it/);
  registry.enable("core.identity");
  assert.throws(() => registry.unregister("core.identity"), /Disable a plugin/);
  registry.disable("core.identity");
  registry.unregister("nursing.handover");
  assert.equal(registry.unregister("core.identity"), true);
});

test("returns immutable snapshots and filters enabled plugins", () => {
  const registry = createPluginRegistry();
  registry.register(definition());
  registry.enable("nursing.handover");
  const snapshot = registry.get("nursing.handover");
  assert.throws(() => { snapshot.enabled = false; }, TypeError);
  assert.equal(registry.list({ enabledOnly: true }).length, 1);
  assert.equal(registry.list({ enabledOnly: false }).length, 1);
  assert.throws(() => registry.list({ enabledOnly: "yes" }), TypeError);
});

test("normalizes duplicate metadata entries and rejects invalid capability lists", () => {
  const registry = createPluginRegistry();
  const plugin = registry.register(definition({
    capabilities: ["handover.read", "handover.read"],
    dependencies: []
  }));
  assert.deepEqual(plugin.capabilities, ["handover.read"]);
  assert.throws(() => registry.register(definition({
    id: "staff.profile",
    capabilities: ["valid", ""]
  })), /array of non-empty strings/);
});

test("rejects self-dependencies and missing plugin lookups safely", () => {
  const registry = createPluginRegistry();
  assert.throws(() => registry.register(definition({
    dependencies: ["nursing.handover"]
  })), /cannot depend on itself/);
  assert.throws(() => registry.enable("missing.plugin"), /not registered/);
  assert.equal(registry.get("missing.plugin"), null);
});

test("rejects dependency cycles when a previously missing dependency is registered", () => {
  const registry = createPluginRegistry();
  registry.register(definition({ id: "module.alpha", dependencies: ["module.beta"] }));
  assert.throws(
    () => registry.register(definition({ id: "module.beta", dependencies: ["module.alpha"] })),
    /dependency cycle/
  );
  assert.equal(registry.get("module.beta"), null);
});
