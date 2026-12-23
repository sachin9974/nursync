import test from "node:test";
import assert from "node:assert/strict";
import { assertTenantScope } from "../../js/core/tenant-scope.js";

test("allows a resource in the active authenticated tenant", () => {
  assert.equal(
    assertTenantScope({ tenantId: "hospital-a", status: "active" }, "hospital-a"),
    true
  );
});

test("blocks cross-tenant resource identifiers", () => {
  assert.throws(
    () => assertTenantScope({ tenantId: "hospital-a", status: "active" }, "hospital-b"),
    /Cross-tenant/
  );
});

test("fails closed for missing, malformed, or inactive context", () => {
  for (const context of [null, {}, { tenantId: "", status: "active" }, { tenantId: "hospital-a", status: "suspended" }]) {
    assert.throws(() => assertTenantScope(context, "hospital-a"));
  }
});

test("fails closed for missing resource tenant identity", () => {
  for (const resourceTenantId of [null, "", "   "]) {
    assert.throws(
      () => assertTenantScope({ tenantId: "hospital-a", status: "active" }, resourceTenantId)
    );
  }
});

test("does not accept an inactive tenant even when identifiers match", () => {
  assert.throws(
    () => assertTenantScope({ tenantId: "hospital-a", status: "suspended" }, "hospital-a"),
    /not active/
  );
});
