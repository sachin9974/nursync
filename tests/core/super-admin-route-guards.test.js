import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);

test("record-level pages deny Super Admin and route to aggregate dashboard", () => {
  for (const path of [
    "js/attendance.js",
    "js/patients.js",
    "js/nursing_staff.js",
    "js/hr-nursing-staff-records.js",
    "js/duty_roster.js"
  ]) {
    const source = readFileSync(new URL(path, root), "utf8");
    assert.match(source, /dashboard\.html/, path);
    if (path === "js/nursing_staff.js") {
      assert.match(source, /!managerRoles\.includes\(profile\.role\)/);
      assert.doesNotMatch(source, /"super_admin"/);
    } else {
      assert.match(source, /super_admin/, path);
    }
  }
});

test("nursing staff sidebar has no Super Admin record-level mode", () => {
  const source = readFileSync(new URL("js/components/nursing-staff-sidebar.js", root), "utf8");
  assert.doesNotMatch(source, /super_admin/);
});

test("attendance page redirects Super Admin before any individual attendance query", () => {
  const source = readFileSync(new URL("js/attendance.js", root), "utf8");
  const redirect = source.indexOf('if (currentProfile?.role === "super_admin")');
  const firstAttendanceRead = source.indexOf("await loadLinkedStaff();");
  assert.notEqual(redirect, -1);
  assert.notEqual(firstAttendanceRead, -1);
  assert.ok(redirect < firstAttendanceRead);
  assert.match(source, /window\.location\.replace\("dashboard\.html"\)/);
  assert.doesNotMatch(source, /isSuperAdminViewer/);
  assert.doesNotMatch(source, /menuItems/);
});

test("duty roster redirects Super Admin before loading individual roster rows", () => {
  const source = readFileSync(new URL("js/duty_roster.js", root), "utf8");
  const redirect = source.indexOf('if (profile?.role === "super_admin")');
  const rosterRead = source.indexOf("await loadRosterRecords();");
  assert.notEqual(redirect, -1);
  assert.notEqual(rosterRead, -1);
  assert.ok(redirect < rosterRead);
  assert.doesNotMatch(source, /Super Admin is always view-only/);
});
