import test from "node:test";
import assert from "node:assert/strict";
import { NURSYNC_ROLE_POLICIES } from "../../js/core/role-policies.js";
import { createPolicyCatalog } from "../../js/core/policy-catalog.js";
import { ROLE_MENUS } from "../../js/components/role-menu-config.js";

const catalog = createPolicyCatalog(NURSYNC_ROLE_POLICIES);
const roles = [
  "super_admin",
  "hospital_admin",
  "hr_manager",
  "nursing_superintendent",
  "deputy_superintendent",
  "assistant_nursing_superintendent",
  "ward_incharge",
  "staff_nurse"
];

test("policy catalog contains exactly the eight approved roles", () => {
  const declared = [...new Set(NURSYNC_ROLE_POLICIES.flatMap(policy => policy.allowedRoles))].sort();
  assert.deepEqual(declared, [...roles].sort());
  assert.equal(declared.includes("quality_manager"), false);
});

test("every policy allows exactly its declared approved roles", () => {
  for (const policy of NURSYNC_ROLE_POLICIES) {
    for (const role of roles) {
      assert.equal(
        catalog.evaluate(policy.id, { role }),
        policy.allowedRoles.includes(role),
        `${policy.id} must ${policy.allowedRoles.includes(role) ? "allow" : "deny"} ${role}`
      );
    }
    assert.equal(catalog.evaluate(policy.id, { role: "quality_manager" }), false);
    assert.equal(catalog.evaluate(policy.id, { role: "unknown_role" }), false);
  }
});

test("policy identifiers are unique and every role list is duplicate-free", () => {
  const ids = NURSYNC_ROLE_POLICIES.map(policy => policy.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const policy of NURSYNC_ROLE_POLICIES) {
    assert.equal(new Set(policy.allowedRoles).size, policy.allowedRoles.length, policy.id);
  }
});

test("Super Admin receives aggregate-only policy and no operational row permissions", () => {
  assert.equal(catalog.evaluate("super-admin.aggregate.read", { role: "super_admin" }), true);
  for (const key of [
    "patients.read",
    "patients.write",
    "attendance.self.read",
    "attendance.hospital.read",
    "attendance.check-in",
    "attendance.review",
    "staff.documents.manage",
    "staff.profile.read",
    "patient-assignment.manage",
    "duty-roster.write",
    "handover.create",
    "handover.leadership.read"
  ]) {
    assert.equal(catalog.evaluate(key, { role: "super_admin" }), false, key);
  }
});

test("role ownership matches approved NurSync workflows", () => {
  assert.equal(catalog.evaluate("employee-reservations.manage", { role: "hr_manager" }), true);
  assert.equal(catalog.evaluate("patients.write", { role: "nursing_superintendent" }), false);
  assert.equal(catalog.evaluate("patients.write", { role: "hospital_admin" }), true);
  assert.equal(catalog.evaluate("patient-assignment.manage", { role: "ward_incharge" }), true);
  assert.equal(catalog.evaluate("staff-ward-assignment.manage", { role: "ward_incharge" }), true);
  assert.equal(catalog.evaluate("handover.create", { role: "staff_nurse" }), true);
  assert.equal(catalog.evaluate("patients.assigned.read", { role: "staff_nurse" }), true);
  assert.equal(catalog.evaluate("patients.write", { role: "staff_nurse" }), false);
  assert.equal(catalog.evaluate("nursing-structure.page.access", { role: "hospital_admin" }), true);
  for (const role of roles.filter(role => role !== "hospital_admin")) {
    assert.equal(catalog.evaluate("nursing-structure.page.access", { role }), false, role);
    assert.equal(catalog.evaluate("nursing-structure.manage", { role }), false, role);
  }
  assert.equal(catalog.evaluate("nursing-structure.manage", { role: "hospital_admin" }), true);
  assert.equal(catalog.evaluate("attendance.review", { role: "assistant_nursing_superintendent" }), true);
  assert.equal(catalog.evaluate("attendance.review", { role: "staff_nurse" }), false);
});

test("Departments and Wards menu is available to Hospital Admin and Nursing Superintendent", () => {
  for (const role of ["hospital_admin", "nursing_superintendent"]) {
    assert.equal(ROLE_MENUS[role].some(item => item[1] === "nursing-department.html"), true, role);
  }
  for (const [role, items] of Object.entries(ROLE_MENUS)) {
    if (["hospital_admin", "nursing_superintendent"].includes(role)) continue;
    assert.equal(
      items.some(item => String(item[1]).startsWith("nursing-department.html")),
      false,
      role
    );
  }
});
