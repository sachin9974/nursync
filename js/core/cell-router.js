/**
 * Fail-closed cell routing registry.
 *
 * Routing is resolved only from an authenticated tenant ID supplied by the
 * application layer. This registry is configuration-only: it does not create
 * cells, discover tenants, or infer routing from browser-controlled values.
 */
const CELL_STATUSES = new Set(["active", "inactive", "maintenance"]);

function requireText(value, label) {
  if (typeof value !== "string" || !value.trim()) {
    throw new TypeError(`${label} must be a non-empty string.`);
  }
  return value.trim();
}

export function createCellRouter(cells = []) {
  if (!Array.isArray(cells)) {
    throw new TypeError("Cell definitions must be an array.");
  }

  const map = new Map();
  for (const definition of cells) {
    if (!definition || typeof definition !== "object" || Array.isArray(definition)) {
      throw new TypeError("Each cell definition must be an object.");
    }

    const tenantId = requireText(definition.tenantId, "Tenant id");
    const cellId = requireText(definition.cellId, "Cell id");
    const status = definition.status === undefined ? "inactive" : requireText(definition.status, "Cell status");

    if (!CELL_STATUSES.has(status)) {
      throw new TypeError("Cell status must be active, inactive, or maintenance.");
    }
    if (map.has(tenantId)) {
      throw new Error(`Duplicate tenant cell mapping for "${tenantId}".`);
    }

    map.set(tenantId, Object.freeze({ tenantId, cellId, status }));
  }

  function resolve(authenticatedTenantId) {
    const tenantId = requireText(authenticatedTenantId, "Authenticated tenant ID");
    const cell = map.get(tenantId);
    if (!cell || cell.status !== "active") {
      throw new Error("No active cell is configured for this tenant.");
    }
    return cell;
  }

  function list() {
    return Object.freeze([...map.values()]);
  }

  return Object.freeze({ resolve, list });
}
