import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getLinkedAttendanceStaff, getAttendanceRows, checkInAttendance, checkOutAttendance } from "../../js/application/use-cases/attendance-workflows.js";

const profile = (role = "ward_incharge") => ({ id: "wi-user", role, is_active: true, hospital_id: "hospital-1" });
function fakeSupabase() {
 const calls = [];
 const supabase = {
  from(table) {
   const query = { table, filters: [], select(){ return this; }, eq(k,v){ this.filters.push([k,v]); return this; },
    limit(){ return this; }, order(){ return this; }, then(resolve,reject) {
     calls.push({ table, filters: this.filters });
     const data = table === "profiles"
      ? [{ id:"wi-user", hospital_id:"hospital-1", full_name:"Ward Incharge", role:"ward_incharge", is_active:true }]
      : table === "staff_attendance" ? [{ id:"a1", profile_id:"wi-user", nursing_staff_id:null }] : [];
     return Promise.resolve({ data, error:null }).then(resolve,reject);
    }};
   return query;
  },
  async rpc(name,args){ calls.push({ rpc:name,args }); return { error:null }; }
 };
 return { supabase, calls };
}

test("Ward Incharge resolves attendance to their own active hospital profile", async () => {
 const { supabase, calls } = fakeSupabase();
 const linked = await getLinkedAttendanceStaff({ supabase, profile: profile() });
 assert.equal(linked.id, "wi-user");
 assert.equal(linked.attendance_subject_type, "profile");
 assert.ok(calls[0].filters.some(([k,v]) => k === "id" && v === "wi-user"));
 assert.ok(calls[0].filters.some(([k,v]) => k === "hospital_id" && v === "hospital-1"));
});

test("Ward Incharge attendance history is restricted to their own profile ID", async () => {
 const { supabase, calls } = fakeSupabase();
 const rows = await getAttendanceRows({ supabase, profile: profile() });
 assert.equal(rows[0].profile_id, "wi-user");
 assert.ok(calls[1].filters.some(([k,v]) => k === "profile_id" && v === "wi-user"));
});

test("Ward Incharge can use check-in and check-out RPCs; non-attendance roles cannot", async () => {
 const { supabase, calls } = fakeSupabase();
 await checkInAttendance({ supabase, profile: profile(), payload: { p_duty_type:"hospital" } });
 await checkOutAttendance({ supabase, profile: profile(), payload: {} });
 await assert.rejects(checkInAttendance({ supabase, profile: profile("hr_manager"), payload: {} }));
 assert.deepEqual(calls.filter(x => x.rpc).map(x => x.rpc), ["nms_attendance_check_in", "nms_attendance_check_out"]);
});

test("Ward Incharge migration preserves nursing staff rows and adds profile-bound attendance safely", () => {
 const path = fileURLToPath(new URL("../../supabase/migrations/20261224140000_enable_ward_incharge_attendance.sql", import.meta.url));
 const sql = readFileSync(path, "utf8");
 assert.match(sql, /add column if not exists profile_id uuid/i);
 assert.match(sql, /alter column nursing_staff_id drop not null/i);
 assert.match(sql, /staff_attendance_subject_exactly_one/i);
 assert.match(sql, /p\.role='ward_incharge'/i);
 assert.match(sql, /v_profile_id := v_user_id/i);
 assert.match(sql, /profile_id = \(select auth\.uid\(\)\)/i);
 assert.match(sql, /storage\.foldername\(objects\.name\).*auth\.uid/s);
 assert.match(sql, /revoke all on function public\.nms_attendance_check_in/i);
 assert.match(sql, /grant execute on function public\.nms_attendance_check_out/i);
});
