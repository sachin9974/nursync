/**
 * NurSync control-plane configuration boundary.
 *
 * This is a client-side configuration resolver, not tenant authorization.
 * Tenant identity must come from a trusted authenticated backend adapter.
 * Feature flags default to disabled and must never replace server-side checks.
 */
function requireProvider(provider, label) {
  if (typeof provider !== "function") throw new TypeError(`${label} must be a function.`);
}

export function createControlPlane({ resolveTenantContext, resolveFeatureFlags } = {}) {
  requireProvider(resolveTenantContext, "resolveTenantContext");
  requireProvider(resolveFeatureFlags, "resolveFeatureFlags");

  async function getTenantContext() {
    const context = await resolveTenantContext();
    if (!context || typeof context !== "object" || Array.isArray(context)) {
      throw new Error("No authenticated tenant context is available.");
    }
    if (typeof context.tenantId !== "string" || !context.tenantId.trim()) {
      throw new Error("Tenant context is missing a valid tenantId.");
    }
    if (context.status !== "active") {
      throw new Error("Tenant is not active.");
    }
    return Object.freeze({
      tenantId: context.tenantId,
      status: context.status,
      plan: typeof context.plan === "string" ? context.plan : "standard"
    });
  }

  async function isFeatureEnabled(featureKey) {
    if (typeof featureKey !== "string" || !/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/.test(featureKey)) {
      throw new TypeError("Feature key format is invalid.");
    }
    const tenant = await getTenantContext();
    const flags = await resolveFeatureFlags(tenant.tenantId);
    if (!flags || typeof flags !== "object" || Array.isArray(flags)) return false;
    // Only explicitly declared own properties count. Prototype-chain values
    // must never activate a feature flag.
    return Object.hasOwn(flags, featureKey) && flags[featureKey] === true;
  }

  return Object.freeze({ getTenantContext, isFeatureEnabled });
}
