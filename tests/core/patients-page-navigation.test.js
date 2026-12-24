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

test("Hospital Admin admission form uses dependent Department to Bed selectors", () => {
  const html = readFileSync(new URL("../../patients.html", import.meta.url), "utf8");
  const source = readFileSync(new URL("../../js/patients.js", import.meta.url), "utf8");
  const repository = readFileSync(new URL("../../js/data/patient-repository.js", import.meta.url), "utf8");
  for (const id of ["admission-department", "admission-floor", "admission-room", "admission-ward", "admission-bed"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(source, /updateAdmissionFloors/);
  assert.match(source, /updateAdmissionRooms/);
  assert.match(source, /updateAdmissionWards/);
  assert.match(source, /populateBedOptions/);
  assert.match(source, /profile\.role === "hospital_admin"/);
  assert.match(repository, /nursing_floors/);
  assert.match(repository, /nursing_rooms/);
  assert.match(repository, /room_id/);
});


test("Admission allocation reads the same Department and Ward master structure", () => {
  const repository = readFileSync(new URL("../../js/data/patient-repository.js", import.meta.url), "utf8");
  const structureRepository = readFileSync(new URL("../../js/data/nursing-structure-repository.js", import.meta.url), "utf8");
  const source = readFileSync(new URL("../../js/patients.js", import.meta.url), "utf8");
  assert.match(repository, /from\("departments"\)/);
  assert.match(repository, /from\("wards"\)/);
  assert.match(repository, /from\("nursing_floors"\)/);
  assert.match(repository, /from\("nursing_rooms"\)/);
  assert.match(repository, /from\("nursing_beds"\)/);
  assert.match(repository, /select\("id,bed_name,bed_type,ward_id,room_id,is_active"\)/);
  assert.match(structureRepository, /select\("id,ward_id,room_id,bed_name,bed_type,is_active"\)/);
  assert.match(source, /roomsById\.get\(bed\.room_id\)/);
  assert.match(source, /selectedWard\.department_id !== selectedDepartment\.id/);
  assert.match(source, /selectedBed\.room_id !== selectedRoom\.id/);
});


test("Non-admitting departments are excluded from Department Master and Patient Admission", () => {
  const excluded = ["Operation Theatre", "Radiology", "Laboratory", "Blood Bank", "Dialysis"];
  const master = readFileSync(new URL("../../js/nursing-department.js", import.meta.url), "utf8");
  const patients = readFileSync(new URL("../../js/patients.js", import.meta.url), "utf8");
  const template = readFileSync(new URL("../../js/application/use-cases/nursing-structure-template.js", import.meta.url), "utf8");
  for (const name of excluded) {
    assert.match(master, new RegExp(name.toLowerCase()));
    assert.match(patients, new RegExp(name.toLowerCase()));
    assert.doesNotMatch(template, new RegExp('\\["' + name + '",'));
  }
  assert.match(master, /departments = \(result\.departments \|\| \[\]\)\.filter/);
  assert.match(patients, /allDepartments = \(workspace\.departments \|\| \[\]\)\.filter/);
});
