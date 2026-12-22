/**
 * Allowlisted execution boundary for trusted, locally bundled plugins.
 * This does not load remote code or replace backend authorization/RLS.
 */

function requireText(value, label) {
  if (typeof value !== "string" || !value.trim()) {
    throw new TypeError(`${label} must be a non-empty string.`);
  }
  return value.trim();
}

function freezeContext(context) {
  return Object.freeze({
    tenantId: requireText(context.tenantId, "Tenant id"),
    actorId: requireText(context.actorId, "Actor id"),
    role: requireText(context.role, "Actor role"),
    requestId: context.requestId == null ? null : requireText(context.requestId, "Request id")
  });
}

export function createPluginExecutor({ registry, assertTenantScope, handlers } = {}) {
  if (!registry || typeof registry.get !== "function") {
    throw new TypeError("A plugin registry is required.");
  }
  if (typeof assertTenantScope !== "function") {
    throw new TypeError("A tenant-scope assertion is required.");
  }
  if (!handlers || typeof handlers !== "object" || Array.isArray(handlers)) {
    throw new TypeError("Trusted plugin handlers must be supplied as an object.");
  }

  const trustedHandlers = new Map();
  for (const [key, handler] of Object.entries(handlers)) {
    if (!key.includes(":") || typeof handler !== "function") {
      throw new TypeError("Each trusted handler must use pluginId:capability and be a function.");
    }
    trustedHandlers.set(key, handler);
  }

  async function execute({ pluginId, capability, context, resourceTenantId, input } = {}) {
    const id = requireText(pluginId, "Plugin id");
    const requestedCapability = requireText(capability, "Capability");
    const plugin = registry.get(id);
    if (!plugin) throw new Error(`Plugin "${id}" is not registered.`);
    if (plugin.enabled !== true) throw new Error(`Plugin "${id}" is not enabled.`);
    if (!plugin.capabilities.includes(requestedCapability)) {
      throw new Error(`Plugin "${id}" has not declared capability "${requestedCapability}".`);
    }

    const scopedContext = freezeContext(context ?? {});
    const targetTenantId = resourceTenantId == null
      ? scopedContext.tenantId
      : requireText(resourceTenantId, "Resource tenant id");
    await assertTenantScope(scopedContext.tenantId, targetTenantId);

    const handler = trustedHandlers.get(`${id}:${requestedCapability}`);
    if (!handler) throw new Error("No trusted local handler is registered for this plugin capability.");

    return handler(Object.freeze({
      context: scopedContext,
      input
    }));
  }

  return Object.freeze({ execute });
}
