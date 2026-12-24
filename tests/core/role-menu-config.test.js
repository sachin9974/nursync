import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { getRoleMenu } from "../../js/components/role-menu-config.js";

const roles = ["super_admin", "hospital_admin", "hr_manager", "nursing_superintendent", "deputy_superintendent", "assistant_nursing_superintendent", "ward_incharge", "staff_nurse"];

test("Hospital Admin receives only the approved menu and no Reports or Role Assignment", () => {
  const items = getRoleMenu("hospital_admin");
  const labels = items.map(item => item[0]);
  assert.deepEqual(labels, [
    "Dashboard",
    "Patient Management",
    "Department & Ward",
    "Role & Access Management",
    "Nursing Superintendent Requests",
    "Nursing Supervisor Requests",
    "Hospital Settings"
  ]);
  assert.ok(items.some(item => item[1] === "patients.html"), "Patient admission and directory remain accessible");
  assert.ok(items.some(item => item[1] === "nursing-department.html"), "Department and ward setup remains accessible");
  assert.equal(labels.includes("Reports"), false);
  assert.equal(labels.includes("Role Assignment"), false);
});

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
  for (const forbidden of ["Attendance", "Nursing Staff", "Departments & Wards", "Wards / Units", "Reports", "Nursing Profile"]) assert.equal(labels.includes(forbidden), false, forbidden);
  assert.ok(labels.includes("Settings"), "Settings is available to all non-Super Admin roles");
});

test("Nursing Superintendent receives only the approved management menu", () => {
  const labels = getRoleMenu("nursing_superintendent").map(item => item[0]);
  assert.deepEqual(labels, ["Dashboard", "Nursing Staff", "User Account Management"]);
});

test("Assistant Nursing Superintendent receives the approved Assistant Nursing Superintendent menu", () => {
  const labels = getRoleMenu("assistant_nursing_superintendent").map(item => item[0]);
  for (const expected of ["Dashboard", "Attendance", "Duty Roster", "Patients", "Nursing Handover", "Settings", "Nursing Staff"]) {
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

test("Departments and Wards navigation is exclusive to Hospital Admin", () => {
  assert.ok(getRoleMenu("hospital_admin").some(item => item[1] === "nursing-department.html"));
  for (const role of roles.filter(role => role !== "hospital_admin")) {
    assert.equal(
      getRoleMenu(role).some(item => String(item[1]).startsWith("nursing-department.html")),
      false,
      role
    );
  }
});


test("every role menu link resolves to a real page or dashboard section", () => {
  const dashboardHtml = readFileSync(new URL("../../dashboard.html", import.meta.url), "utf8");
  for (const role of roles) {
    for (const [label, href] of getRoleMenu(role)) {
      const [page, hash = ""] = href.split("#");
      if (page === "dashboard.html" && hash) {
        assert.match(dashboardHtml, new RegExp(`\\bid=["']${hash}["']`), `${role}: ${label}`);
      } else {
        assert.ok(existsSync(new URL(`../../${page}`, import.meta.url)), `${role}: ${label} -> ${page}`);
      }
    }
  }
});

test("no role menu exposes the unfinished Reports destination", () => {
  for (const role of roles) {
    assert.equal(getRoleMenu(role).some(item => item[0] === "Reports" || item[1] === "dashboard.html#reports"), false, role);
  }
});
