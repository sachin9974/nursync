import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getRoleMenu } from "../../js/components/role-menu-config.js";

test("Staff Nurse central menu includes read-only Patients without Nursing Staff management", () => {
  const menu = getRoleMenu("staff_nurse");
  const labels = menu.map(item => item[0]);
  assert.ok(labels.includes("Dashboard"));
  assert.ok(labels.includes("My Profile"));
  assert.ok(labels.includes("Attendance"));
  assert.ok(labels.includes("My Assigned Patients"));
  assert.equal(labels.includes("Nursing Staff"), false);
});

test("Patients page relies on central role navigation and keeps Staff Nurse registration hidden", () => {
  const source = readFileSync(new URL("../../js/patients.js", import.meta.url), "utf8");
  assert.match(source, /applyRoleSidebar\(profile\)/);
  assert.match(source, /profile\.role !== "hospital_admin"/);
  assert.match(source, /registrationSection\.hidden = true/);
  assert.match(source, /profile\.role !== "hospital_admin"/);
  assert.match(source, /admissionForm && profile\.role === "hospital_admin"/);
  assert.match(source, /!currentProfile \|\| currentProfile\.role !== "hospital_admin"/);
  assert.doesNotMatch(source, /menuItems/);
  assert.doesNotMatch(source, /staff-profile-page-nav/);
  assert.doesNotMatch(source, /staffNurseMenuOrder/);
});

test("Deputy and Assistant Nursing Superintendent receive read-only patient directory access", () => {
  const source = readFileSync(new URL("../../js/patients.js", import.meta.url), "utf8");
  assert.match(source, /"deputy_superintendent",\s*"assistant_nursing_superintendent",\s*"staff_nurse",\s*"ward_incharge"/);
  const policies = readFileSync(new URL("../../js/core/role-policies.js", import.meta.url), "utf8");
  assert.match(policies, /id:"patients\.read",allowedRoles:\["hospital_admin","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge"\]/);
  assert.match(source, /registrationSection\.hidden = true/);
});
