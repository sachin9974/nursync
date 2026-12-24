// Public integration surface for the Phase 1/2 architecture foundation.
// These are contracts and reusable primitives; they do not replace trusted
// Supabase Edge Functions, database transactions, or Row Level Security.
export * from "./core/container.js";
export * from "./core/errors.js";
export * from "./core/event-bus.js";
export * from "./core/module-registry.js";
export * from "./core/plugin-host.js";
export * from "./core/ports.js";
export * from "./core/runtime.js";
export * from "./core/workflow-engine.js";
export * from "./modules/tenant-control-plane.js";
export * from "./modules/tenant-invitations.js";
export * from "./security/policy.js";
export * from "./security/tenant-access.js";
