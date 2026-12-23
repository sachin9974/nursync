import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const path = fileURLToPath(new URL("../../supabase/migrations/20261222073000_restrict_attendance_rpc_to_staff_nurse.sql", import.meta.url));
const sql = readFileSync(path, "utf8");
for (const name of ["nms_attendance_check_in", "nms_attendance_check_out"]) {
 test(name + " requires Staff Nurse role before staff lookup", () => {
  const start = sql.indexOf("create or replace function public." + name);
  assert.notEqual(start, -1);
  const next = sql.indexOf("create or replace function public.", start + 1);
  const block = sql.slice(start, next < 0 ? sql.length : next);
  const authCheck = block.indexOf("if v_user_id is null");
  const roleCheck = block.indexOf("if public.nms_role() is distinct from 'staff_nurse'");
  const staffLookup = block.indexOf("from public.nursing_staff");
  assert.ok(authCheck >= 0 && roleCheck > authCheck && staffLookup > roleCheck);
  assert.ok(block.toLowerCase().includes("security definer"));
  assert.ok(block.toLowerCase().includes("set search_path to ''"));
  assert.ok(block.includes("using errcode = '42501'"));
 });
}
test("attendance RPC grants are authenticated-only", () => {
 assert.equal((sql.match(/revoke all on function public\.nms_attendance_check_/g) || []).length, 2);
 assert.equal((sql.match(/grant execute on function public\.nms_attendance_check_/g) || []).length, 2);
 assert.ok(sql.includes("from public,anon,authenticated;"));
 assert.ok(sql.includes("to authenticated;"));
});

test("primary ward lookup returns no ward for non-Staff-Nurse roles", () => {
 const start = sql.indexOf("create or replace function public.nms_get_my_primary_ward()");
 assert.notEqual(start, -1);
 const block = sql.slice(start);
 const candidatesStart = block.indexOf("my_staff_candidates as (");
 const staffLookup = block.indexOf("from public.nursing_staff ns", candidatesStart);
 const roleGate = block.indexOf("where public.nms_role() = 'staff_nurse'", staffLookup);
 const candidatesEnd = block.indexOf("),", candidatesStart);
 const uniqueProfileGate = block.indexOf("select count(*) from my_staff_candidates) = 1");
 assert.ok(candidatesStart >= 0 && staffLookup > candidatesStart);
 assert.ok(roleGate > staffLookup && (candidatesEnd < 0 || roleGate < candidatesEnd));
 assert.ok(uniqueProfileGate > candidatesEnd);
 assert.ok(block.includes("revoke all on function public.nms_get_my_primary_ward() from public, anon, authenticated;"));
 assert.ok(block.includes("grant execute on function public.nms_get_my_primary_ward() to authenticated;"));
});

test("attendance check-in and check-out resolve exactly one active staff profile in the authenticated hospital", () => {
 const checkInStart = sql.indexOf("create or replace function public.nms_attendance_check_in");
 const checkOutStart = sql.indexOf("create or replace function public.nms_attendance_check_out");
 const wardStart = sql.indexOf("create or replace function public.nms_get_my_primary_ward");
 const checkIn = sql.slice(checkInStart, checkOutStart);
 const checkOut = sql.slice(checkOutStart, wardStart);
 for (const [name, block] of [["check-in", checkIn], ["check-out", checkOut]]) {
  assert.match(block, /ns\.hospital_id\s*=\s*public\.nms_hospital_id\(\)/i, name);
  assert.match(block, /coalesce\(ns\.employment_status,\s*'active'\)\s*=\s*'active'/i, name);
  assert.match(block, /count\(\*\)::integer\s+into\s+v_staff_count/i, name);
  assert.match(block, /v_staff_count\s*<>\s*1/i, name);
 }
});

test("attendance check-in rejects a null duty type explicitly", () => {
 const start = sql.indexOf("create or replace function public.nms_attendance_check_in");
 const end = sql.indexOf("create or replace function public.nms_attendance_check_out", start);
 const block = sql.slice(start, end);
 assert.match(block, /p_duty_type\s+is\s+null\s+or\s+p_duty_type\s+not\s+in/i);
});

test("primary ward RPC fails closed unless exactly one active same-hospital staff profile exists", () => {
 const start = sql.indexOf("create or replace function public.nms_get_my_primary_ward");
 const block = sql.slice(start);
 assert.match(block, /my_staff_candidates\s+as\s*\(/i);
 assert.match(block, /ns\.hospital_id\s*=\s*public\.nms_hospital_id\(\)/i);
 assert.match(block, /ns\.employment_status\s*=\s*'active'/i);
 assert.match(block, /select\s+count\(\*\)\s+from\s+my_staff_candidates\)\s*=\s*1/i);
 assert.doesNotMatch(block, /order\s+by\s+ns\.created_at\s+desc\s+limit\s+1/i);
});
