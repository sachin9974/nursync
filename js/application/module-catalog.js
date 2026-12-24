import { MODULES } from "../../assets/js/modules/manifest.js";
import * as architectureFoundation from "../../assets/js/foundation.js";

const ALLOWED_OWNERS = new Set([
  "platform", "hospital_admin", "hr_manager", "ward_incharge",
  "staff_member", "nursing_leadership", "nursing_staff",
  "designated_approver", "read_model", "audit"
]);

function validateModules(modules) {
  if (!Array.isArray(modules) || modules.length !== 12) {
    throw new TypeError("NurSync must register exactly twelve architecture modules.");
  }
  const byId = new Map();
  for (const module of modules) {
    if (!module || typeof module.id !== "string" || !module.id.trim() ||
        byId.has(module.id) || typeof module.version !== "string" ||
        !ALLOWED_OWNERS.has(module.owner) || !["domain", "application"].includes(module.layer) ||
        !Array.isArray(module.dependencies)) {
      throw new TypeError("Invalid or duplicate NurSync module descriptor.");
    }
    byId.set(module.id, Object.freeze({
      ...module,
      dependencies: Object.freeze([...module.dependencies])
    }));
  }
  for (const module of byId.values()) {
    for (const dependency of module.dependencies) {
      if (!byId.has(dependency) || dependency === module.id) {
        throw new Error("Unknown or self-referencing module dependency: " + module.id + " -> " + dependency);
      }
    }
  }
  const visiting = new Set();
  const visited = new Set();
  function visit(id) {
    if (visiting.has(id)) throw new Error("Circular module dependency detected at " + id);
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dependency of byId.get(id).dependencies) visit(dependency);
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of byId.keys()) visit(id);
  return [...byId.values()];
}

export function createModuleCatalog(modules = MODULES) {
  const validated = Object.freeze(validateModules(modules));
  const byId = new Map(validated.map(module => [module.id, module]));
  return Object.freeze({
    get(id) { return byId.get(id) ?? null; },
    list() { return validated; },
    has(id) { return byId.has(id); },
    foundation: architectureFoundation
  });
}
