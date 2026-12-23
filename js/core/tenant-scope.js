/**
 * NurSync tenant-scope consistency guard.
 *
 * This is a fail-closed client-side consistency check only. It does not
 * authenticate a user, authorize access, or replace Supabase RLS / backend
 * authorization. The context must originate from a trusted authenticated
 * server adapter; never from URL, localStorage, or caller-controlled input.
 */

function requireNonEmptyString(value, label) {
  if (typeof value !== "string" || !value.trim()) {
    throw new TypeError(`${label} must be a non-empty string.`);
  }
}

export function assertTenantScope(context, resourceTenantId) {
  if (!context || typeof context !== "object" || Array.isArray(context)) {
    throw new Error("Authenticated tenant context is required.");
  }

  requireNonEmptyString(context.tenantId, "Authenticated tenantId");
  requireNonEmptyString(resourceTenantId, "Resource tenantId");

  if (context.status !== "active") {
    throw new Error("Tenant is not active.");
  }

  if (context.tenantId !== resourceTenantId) {
    throw new Error("Cross-tenant resource access was blocked.");
  }

  return true;
}
