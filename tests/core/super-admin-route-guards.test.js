import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
const root=new URL("../../",import.meta.url);
test("record-level pages redirect Super Admin to aggregate dashboard",()=>{for(const path of ["js/attendance.js","js/patients.js","js/nursing_staff.js","js/hr-nursing-staff-records.js","js/duty_roster.js"]){const source=readFileSync(new URL(path,root),"utf8");assert.match(source,/super_admin/);assert.match(source,/dashboard\.html/);}});
