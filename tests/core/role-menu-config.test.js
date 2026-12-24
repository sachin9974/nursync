import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { getRoleMenu } from "../../js/components/role-menu-config.js";

const roles = ["super_admin", "hospital_admin", "hr_manager", "nursing_superintendent", "deputy_superintendent", "assistant_nursing_superintendent", "ward_incharge", "staff_nurse"];

test("Nursing Profile navigation is HR Manager only", () => {
  for (const role of roles) {
    const labels = getRoleMenu(role).map(item => item[0]);
    assert.equal(labels.includes("Nursing Profile"), role === "hr_manager", role);
  }
});

test("HR Manager receives the four separate employee workspaces", () => {
  const labels = getRoleMenu("hr_manager").map(item => item[0]);
  for (const expected of ["Create Employee", "Reserve Employee", "Document Verification", "Nursing Profile"]) assert.ok(labels.includes(expected), expected);
});

test("Staff Nurse menu is self-service and read-only", () => {
  const labels = getRoleMenu("staff_nurse").map(item => item[0]);
  for (const expected of ["Dashboard", "My Profile", "Attendance", "Patients", "My Assigned Patients", "Duty Roster", "Nursing Handover"]) assert.ok(labels.includes(expected), expected);
  assert.equal(labels.includes("Nursing Staff"), false);
  assert.equal(labels.includes("Nursing Profile"), false);
});

test("Ward Incharge menu contains only assigned-ward operational workflows", () => {
  const labels = getRoleMenu("ward_incharge").map(item => item[0]);
  for (const expected of ["Dashboard", "Ward Patients", "Duty Roster", "Staff Ward Assignment", "Patient Assignment"]) assert.ok(labels.includes(expected), expected);
  for (const forbidden of ["Attendance", "Nursing Staff", "Departments & Wards", "Wards / Units", "Reports", "Settings", "Nursing Profile"]) assert.equal(labels.includes(forbidden), false, forbidden);
});

test("Nursing Superintendent receives only Dashboard, Nursing Staff and User Account Management", () => {
  const labels = getRoleMenu("nursing_superintendent").map(item => item[0]);
  assert.deepEqual(labels, ["Dashboard", "Nursing Staff", "User Account Management"]);
});

test("Assistant Nursing Superintendent receives the approved Assistant Nursing Superintendent menu", () => {
  const labels = getRoleMenu("assistant_nursing_superintendent").map(item => item[0]);
  for (const expected of ["Dashboard", "Attendance", "Duty Roster", "Patients", "Nursing Handover", "Wards / Units", "Reports", "Settings", "Nursing Staff", "Departments & Wards"]) {
    assert.ok(labels.includes(expected), expected);
  }
  assert.equal(getRoleMenu("nursing_supervisor"), null);
});

test("Ward Incharge cannot open the hospital-wide Nursing Staff directory", () => {
  const source = readFileSync(new URL("../../js/nursing_staff.js", import.meta.url), "utf8");
  const roles = source.match(/const managerRoles = \[([\s\S]*?)\];/);
  assert.ok(roles);
  assert.doesNotMatch(roles[1], /ward_incharge/);
});
