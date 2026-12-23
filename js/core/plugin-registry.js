/**
 * Trusted-code plugin registry for NurSync.
 *
 * This registry manages metadata and dependency state only. It does not load
 * remote code, evaluate scripts, grant permissions, or bypass backend RLS.
 * Plugin capabilities are declarations for review, not authorization.
 */

const PLUGIN_ID_PATTERN = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/;
const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

function requireString(value, label) {
  if (typeof value !== "string" || !value.trim()) {
    throw new TypeError(`${label} must be a non-empty string.`);
  }
  return value.trim();
}

function normalizeStringList(value, label) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some(item => typeof item !== "string" || !item.trim())) {
    throw new TypeError(`${label} must be an array of non-empty strings.`);
  }
  return [...new Set(value.map(item => item.trim()))];
}

function clonePlugin(plugin) {
  return Object.freeze({
    ...plugin,
    dependencies: Object.freeze([...plugin.dependencies]),
    capabilities: Object.freeze([...plugin.capabilities]),
    enabled: plugin.enabled
  });
}

export function createPluginRegistry() {
  const plugins = new Map();

  function register(definition) {
    if (!definition || typeof definition !== "object" || Array.isArray(definition)) {
      throw new TypeError("Plugin definition must be an object.");
    }

    const id = requireString(definition.id, "Plugin id");
    const version = requireString(definition.version, "Plugin version");
    const name = requireString(definition.name, "Plugin name");

    if (!PLUGIN_ID_PATTERN.test(id)) throw new TypeError("Plugin id format is invalid.");
    if (!VERSION_PATTERN.test(version)) throw new TypeError("Plugin version must use semantic version format.");
    if (plugins.has(id)) throw new Error(`Plugin "${id}" is already registered.`);

    const dependencies = normalizeStringList(definition.dependencies, "Plugin dependencies");
    const capabilities = normalizeStringList(definition.capabilities, "Plugin capabilities");

    if (dependencies.includes(id)) throw new Error("A plugin cannot depend on itself.");

    // Validate the dependency graph before mutating registry state. Missing
    // dependencies are allowed during staged registration, but known cycles
    // are rejected immediately so no plugin set can become permanently stuck.
    const graph = new Map([...plugins].map(([pluginId, plugin]) => [pluginId, plugin.dependencies]));
    graph.set(id, dependencies);
    const visiting = new Set();
    const visited = new Set();
    function visit(pluginId) {
      if (visiting.has(pluginId)) throw new Error("Plugin dependency cycle detected.");
      if (visited.has(pluginId)) return;
      visiting.add(pluginId);
      for (const dependency of graph.get(pluginId) ?? []) {
        if (graph.has(dependency)) visit(dependency);
      }
      visiting.delete(pluginId);
      visited.add(pluginId);
    }
    visit(id);

    const plugin = {
      id,
      version,
      name,
      description: typeof definition.description === "string" ? definition.description.trim() : "",
      dependencies,
      capabilities,
      enabled: false
    };

    plugins.set(id, plugin);
    return clonePlugin(plugin);
  }

  function enable(id) {
    const pluginId = requireString(id, "Plugin id");
    const plugin = plugins.get(pluginId);
    if (!plugin) throw new Error(`Plugin "${pluginId}" is not registered.`);

    const missing = plugin.dependencies.filter(dependency => !plugins.has(dependency));
    if (missing.length) {
      throw new Error(`Plugin "${pluginId}" has missing dependencies: ${missing.join(", ")}.`);
    }

    const disabled = plugin.dependencies.filter(dependency => !plugins.get(dependency).enabled);
    if (disabled.length) {
      throw new Error(`Enable dependencies first: ${disabled.join(", ")}.`);
    }

    plugin.enabled = true;
    return clonePlugin(plugin);
  }

  function disable(id) {
    const pluginId = requireString(id, "Plugin id");
    const plugin = plugins.get(pluginId);
    if (!plugin) return false;

    const activeDependents = [...plugins.values()]
      .filter(candidate => candidate.enabled && candidate.dependencies.includes(pluginId))
      .map(candidate => candidate.id);

    if (activeDependents.length) {
      throw new Error(`Disable dependent plugins first: ${activeDependents.join(", ")}.`);
    }

    plugin.enabled = false;
    return true;
  }

  function unregister(id) {
    const pluginId = requireString(id, "Plugin id");
    const plugin = plugins.get(pluginId);
    if (!plugin) return false;
    if (plugin.enabled) throw new Error("Disable a plugin before unregistering it.");

    const dependents = [...plugins.values()]
      .filter(candidate => candidate.dependencies.includes(pluginId))
      .map(candidate => candidate.id);
    if (dependents.length) {
      throw new Error(`Cannot unregister; plugins depend on it: ${dependents.join(", ")}.`);
    }

    return plugins.delete(pluginId);
  }

  function get(id) {
    const plugin = plugins.get(requireString(id, "Plugin id"));
    return plugin ? clonePlugin(plugin) : null;
  }

  function list({ enabledOnly = false } = {}) {
    if (typeof enabledOnly !== "boolean") {
      throw new TypeError("enabledOnly must be a boolean.");
    }
    return [...plugins.values()]
      .filter(plugin => !enabledOnly || plugin.enabled)
      .map(clonePlugin);
  }

  return Object.freeze({ register, enable, disable, unregister, get, list });
}

export const nursyncPluginRegistry = createPluginRegistry();
