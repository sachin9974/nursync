/**
 * NurSync application composition root.
 *
 * Composes client-side architecture primitives after the authenticated
 * profile has been loaded. These primitives coordinate UI modules only:
 * Supabase RLS and trusted Edge Functions remain the authorization boundary.
 */
import { createControlPlane } from "../core/control-plane.js";
import { createPluginRegistry } from "../core/plugin-registry.js";
import { createEventBus } from "../core/event-bus.js";
import { createPolicyCatalog } from "../core/policy-catalog.js";
import { createCircuitBreaker } from "../core/circuit-breaker.js";

const APPROVED_ROLES = Object.freeze([
  "super_admin",
  "hospital_admin",
  "hr_manager",
  "nursing_superintendent",
  "deputy_superintendent",
  "nursing_supervisor",
  "ward_incharge",
  "staff_nurse"
]);

const SAFE_SERVICE_NAMES = new Set([
  "directory-read",
  "reference-data-read",
  "notification-status-read"
]);

export function createNurSyncRuntime({ profile } = {}) {
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
    throw new TypeError("A verified authenticated profile is required.");
  }
  if (!APPROVED_ROLES.includes(profile.role) || profile.is_active !== true) {
    throw new Error("The authenticated profile is not eligible for NurSync runtime.");
  }

  const controlPlane = createControlPlane({
    resolveTenantContext: async () => {
      if (profile.role === "super_admin" || !profile.hospital_id) {
        throw new Error("This account does not have a hospital tenant context.");
      }
      return { tenantId: profile.hospital_id, status: "active" };
    },
    // No client-side feature flag can activate a server capability.
    resolveFeatureFlags: async () => Object.freeze({})
  });

  const policyCatalog = createPolicyCatalog([
    { id: "dashboard.view", allowedRoles: APPROVED_ROLES }
  ]);
  const pluginRegistry = createPluginRegistry();
  const events = createEventBus();
  const serviceBreakers = new Map();

  function getServiceBreaker(serviceName) {
    if (!SAFE_SERVICE_NAMES.has(serviceName)) {
      throw new Error("No resilience adapter is registered for this service.");
    }
    if (!serviceBreakers.has(serviceName)) {
      serviceBreakers.set(serviceName, createCircuitBreaker({
        failureThreshold: 3,
        resetTimeoutMs: 30000
      }));
    }
    return serviceBreakers.get(serviceName);
  }

  const capabilities = Object.freeze({
    cellRouting: false,
    durableWorkflows: false,
    fhirR4Exchange: false,
    aiAssistance: false
  });

  events.emit("application.session.ready", Object.freeze({
    role: profile.role,
    tenantScoped: profile.role !== "super_admin" && Boolean(profile.hospital_id)
  }));

  return Object.freeze({
    controlPlane,
    pluginRegistry,
    events,
    policyCatalog,
    getServiceBreaker,
    capabilities
  });
}
