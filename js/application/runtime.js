/**
 * NurSync application composition root.
 * Client orchestration only; Supabase RLS and trusted Edge Functions remain authoritative.
 */
import { createControlPlane } from "../core/control-plane.js";
import { createPluginRegistry } from "../core/plugin-registry.js";
import { createPluginExecutor } from "../core/plugin-executor.js";
import { createEventBus } from "../core/event-bus.js";
import { createPolicyCatalog } from "../core/policy-catalog.js";
import { createCircuitBreaker } from "../core/circuit-breaker.js";
import { createCellRouter } from "../core/cell-router.js";
import { assertTenantScope } from "../core/tenant-scope.js";
import { NURSYNC_ROLE_POLICIES } from "../core/role-policies.js";
import { createWorkflowCommand } from "./workflows/workflow-contract.js";
import { createDurableWorkflowEngine } from "./workflows/durable-workflow-engine.js";
import * as fhirR4 from "../interoperability/fhir-r4-adapter.js";
import { createApprovedKnowledgeContext } from "../ai/approved-knowledge-context.js";
import { APPROVED_NURSYNC_ROLES } from "./use-cases/auth-workflows.js";
import { createModuleCatalog } from "./module-catalog.js";

const SAFE_SERVICE_NAMES = new Set(["directory-read", "reference-data-read", "notification-status-read"]);

export function createNurSyncRuntime({ profile, durableWorkflowStore } = {}) {
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
    throw new TypeError("A verified authenticated profile is required.");
  }
  if (!APPROVED_NURSYNC_ROLES.includes(profile.role) || profile.is_active !== true) {
    throw new Error("The authenticated profile is not eligible for NurSync runtime.");
  }

  const moduleCatalog = createModuleCatalog();

  const controlPlane = createControlPlane({
    resolveTenantContext: async () => {
      if (profile.role === "super_admin" || !profile.hospital_id) {
        throw new Error("This account does not have a hospital tenant context.");
      }
      return { tenantId: profile.hospital_id, status: "active" };
    },
    resolveFeatureFlags: async () => Object.freeze({})
  });

  async function assertResourceTenant(resourceTenantId) {
    const tenantContext = await controlPlane.getTenantContext();
    return assertTenantScope(tenantContext, resourceTenantId);
  }

  const policyCatalog = createPolicyCatalog(NURSYNC_ROLE_POLICIES);
  const pluginRegistry = createPluginRegistry();
  [
    { id: "nursync.core", version: "1.0.0", name: "NurSync Core", capabilities: ["authentication", "tenant-context", "policy-metadata"] },
    { id: "nursync.nursing-operations", version: "1.0.0", name: "Nursing Operations", dependencies: ["nursync.core"], capabilities: ["attendance", "duty-roster", "handover", "patient-assignment"] },
    { id: "nursync.fhir-r4", version: "1.0.0", name: "FHIR R4 Interoperability Boundary", dependencies: ["nursync.core"], capabilities: ["fhir-r4-mapping"] },
    { id: "nursync.ai-assistance", version: "1.0.0", name: "Approved Knowledge Assistance Boundary", dependencies: ["nursync.core"], capabilities: ["approved-knowledge-context"] }
  ].forEach(definition => pluginRegistry.register(definition));

  // Only trusted, locally bundled handlers can be supplied. No remote plugin
  // code is loaded, and the executor independently enforces tenant scope.
  const pluginExecutor = createPluginExecutor({
    registry: pluginRegistry,
    assertTenantScope,
    handlers: Object.freeze({})
  });

  const events = createEventBus();
  const cellRouter = createCellRouter([]);
  const serviceBreakers = new Map();

  function getServiceBreaker(serviceName) {
    if (!SAFE_SERVICE_NAMES.has(serviceName)) {
      throw new Error("No resilience adapter is registered for this service.");
    }
    if (!serviceBreakers.has(serviceName)) {
      serviceBreakers.set(serviceName, createCircuitBreaker({ failureThreshold: 3, resetTimeoutMs: 30000 }));
    }
    return serviceBreakers.get(serviceName);
  }

  async function executeResilientRead(serviceName, operation) {
    if (!SAFE_SERVICE_NAMES.has(serviceName) || typeof operation !== "function") {
      throw new Error("Only allowlisted non-clinical read operations may use this resilience adapter.");
    }
    const breaker = getServiceBreaker(serviceName);
    if (!breaker.canAttempt()) throw new Error("Read service circuit is open; retry after the reset window.");
    try {
      const result = await operation();
      breaker.recordSuccess();
      return result;
    } catch (error) {
      breaker.recordFailure();
      throw error;
    }
  }

  const durableWorkflowEngine = durableWorkflowStore
    ? createDurableWorkflowEngine({ store: durableWorkflowStore })
    : null;

  const capabilities = Object.freeze({
    controlPlane: true,
    composableModules: true,
    moduleCatalog: true,
    cleanArchitecture: true,
    pluginMetadataRegistry: true,
    pluginExecutionBoundary: true,
    tenantScopeGuard: true,
    eventBus: true,
    cellRouting: false,
    durableWorkflows: Boolean(durableWorkflowEngine),
    policyCatalog: true,
    fhirR4Mapping: true,
    fhirR4Exchange: false,
    approvedKnowledgeBoundary: true,
    aiAssistance: false,
    autonomicReadCircuitBreaker: true
  });

  events.emit("application.session.ready", Object.freeze({
    role: profile.role,
    tenantScoped: profile.role !== "super_admin" && Boolean(profile.hospital_id)
  }));

  return Object.freeze({
    controlPlane,
    moduleCatalog,
    assertResourceTenant,
    pluginRegistry,
    pluginExecutor,
    events,
    policyCatalog,
    cellRouter,
    getServiceBreaker,
    executeResilientRead,
    createWorkflowCommand,
    durableWorkflowEngine,
    fhirR4,
    createApprovedKnowledgeContext,
    capabilities
  });
}
