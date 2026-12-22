import test from "node:test";
import assert from "node:assert/strict";
import { getRoleMenu } from "../../js/components/role-menu-config.js";

const roles = [
  "super_admin",
  "hospital_admin",
  "hr_manager",
  "nursing_superintendent",
  "deputy_superintendent",
  "nursing_supervisor",
  "ward_incharge",
  "staff_nurse"
];

test("Nursing Profile navigation is HR Manager only", () => {
  for (const role of roles) {
    const labels = getRoleMenu(role).map(item => item[0]);
    assert.equal(labels.includes("Nursing Profile"), role === "hr_manager", role);
  }
});

test("HR Manager receives the four separate employee workspaces", () => {
  const labels = getRoleMenu("hr_manager").map(item => item[0]);
  for (const expected of [
    "Create Employee",
    "Reserve Employee",
    "Document Verification",
    "Nursing Profile"
  ]) {
    assert.ok(labels.includes(expected), expected);
  }
});

test("Staff Nurse menu is self-service and read-only, without Nursing Staff management", () => {
  const labels = getRoleMenu("staff_nurse").map(item => item[0]);
  assert.ok(labels.includes("Dashboard"));
  assert.ok(labels.includes("My Profile"));
  assert.ok(labels.includes("Attendance"));
  assert.ok(labels.includes("Patients"));
  assert.equal(labels.includes("Nursing Staff"), false);
  assert.equal(labels.includes("Nursing Profile"), false);
});
