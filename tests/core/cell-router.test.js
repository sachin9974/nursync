import test from "node:test";
import assert from "node:assert/strict";
import { createCellRouter } from "../../js/core/cell-router.js";

test("resolves only an explicitly configured active tenant mapping", () => {
  const router = createCellRouter([
    { tenantId: "hospital-a", cellId: "cell-west", status: "active" }
  ]);
  assert.deepEqual(router.resolve("hospital-a"), {
    tenantId: "hospital-a", cellId: "cell-west", status: "active"
  });
  assert.throws(() => router.resolve("hospital-b"), /No active cell/);
  assert.throws(() => router.resolve(""), /Authenticated tenant ID/);
});

test("defaults omitted status to inactive and fails closed", () => {
  const router = createCellRouter([{ tenantId: "hospital-a", cellId: "cell-a" }]);
  assert.equal(router.list()[0].status, "inactive");
  assert.throws(() => router.resolve("hospital-a"), /No active cell/);
});

test("rejects duplicate tenants and invalid cell definitions", () => {
  assert.throws(() => createCellRouter([
    { tenantId: "hospital-a", cellId: "cell-a" },
    { tenantId: "hospital-a", cellId: "cell-b" }
  ]), /Duplicate tenant/);
  assert.throws(() => createCellRouter([{ tenantId: " ", cellId: "cell-a" }]), /Tenant id/);
  assert.throws(() => createCellRouter([{ tenantId: "hospital-a", cellId: " " }]), /Cell id/);
  assert.throws(() => createCellRouter([{ tenantId: "hospital-a", cellId: "cell-a", status: "ready" }]), /Cell status/);
  assert.throws(() => createCellRouter([null]), /must be an object/);
  assert.throws(() => createCellRouter({}), /must be an array/);
});

test("maintenance cells remain unavailable and mappings are immutable snapshots", () => {
  const router = createCellRouter([
    { tenantId: "hospital-a", cellId: "cell-a", status: "maintenance" }
  ]);
  assert.throws(() => router.resolve("hospital-a"), /No active cell/);
  const snapshot = router.list();
  assert.throws(() => snapshot.push({}), TypeError);
  assert.throws(() => { snapshot[0].status = "active"; }, TypeError);
  assert.equal(router.list()[0].status, "maintenance");
});
