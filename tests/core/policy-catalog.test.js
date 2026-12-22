import test from "node:test";
import assert from "node:assert/strict";
import { createPolicyCatalog } from "../../js/core/policy-catalog.js";

test("evaluates an explicitly declared role and denies others by default", () => {
  const catalog = createPolicyCatalog([
    { id: "staff.profile.read", allowedRoles: ["hr_manager", "nursing_superintendent"] }
  ]);
  assert.equal(catalog.evaluate("staff.profile.read", { role: "hr_manager" }), true);
  assert.equal(catalog.evaluate("staff.profile.read", { role: "staff_nurse" }), false);
  assert.equal(catalog.evaluate("unknown.policy", { role: "hr_manager" }), false);
});

test("rejects malformed policy identifiers and role identifiers", () => {
  assert.throws(
    () => createPolicyCatalog([{ id: "Bad ID", allowedRoles: ["hr_manager"] }]),
    TypeError
  );
  assert.throws(
    () => createPolicyCatalog([{ id: "valid.id", allowedRoles: [] }]),
    TypeError
  );
  assert.throws(
    () => createPolicyCatalog([{ id: "valid.id", allowedRoles: ["HR Manager"] }]),
    TypeError
  );
  assert.throws(
    () => createPolicyCatalog([{ id: "valid.id", allowedRoles: [""] }]),
    TypeError
  );
  assert.throws(
    () => createPolicyCatalog([
      { id: "same.id", allowedRoles: ["hr_manager"] },
      { id: "same.id", allowedRoles: ["hospital_admin"] }
    ]),
    /Duplicate/
  );
});

test("policy snapshots and role lists are immutable", () => {
  const catalog = createPolicyCatalog([
    { id: "profile.read", allowedRoles: ["hr_manager", "hr_manager"] }
  ]);
  const policy = catalog.getPolicy("profile.read");
  assert.deepEqual(policy.allowedRoles, ["hr_manager"]);
  assert.throws(() => policy.allowedRoles.push("super_admin"), TypeError);
  assert.throws(() => catalog.list().push(policy), TypeError);
});

test("missing or malformed principals fail closed", () => {
  const catalog = createPolicyCatalog([
    { id: "attendance.read", allowedRoles: ["hr_manager"] }
  ]);
  for (const principal of [
    null,
    {},
    { role: "" },
    { role: 4 },
    { role: "HR Manager" },
    { role: " hr_manager " }
  ]) {
    assert.equal(catalog.evaluate("attendance.read", principal), false);
  }
});
