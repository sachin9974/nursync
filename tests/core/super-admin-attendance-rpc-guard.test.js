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
 const cteStart = block.indexOf("my_staff as (");
 const staffLookup = block.indexOf("from public.nursing_staff ns", cteStart);
 const roleGate = block.indexOf("where public.nms_role() = 'staff_nurse'", staffLookup);
 const cteEnd = block.indexOf("),", cteStart);
 assert.ok(cteStart >= 0 && staffLookup > cteStart);
 assert.ok(roleGate > staffLookup && (cteEnd < 0 || roleGate < cteEnd));
 assert.ok(block.includes("revoke all on function public.nms_get_my_primary_ward() from public, anon, authenticated;"));
 assert.ok(block.includes("grant execute on function public.nms_get_my_primary_ward() to authenticated;"));
});
