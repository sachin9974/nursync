import test from "node:test";
import assert from "node:assert/strict";
import { getStaffNurseDashboardOverview } from "../../js/application/use-cases/get-staff-nurse-dashboard-overview.js";

function makeSupabase({ assignment = "ward-1", attendanceError = null, attendanceRow = null } = {}) {
  const calls = [];
  const supabase = {
    from(table) {
      const query = {
        table, filters: [], select() { return this; },
        eq(key, value) { this.filters.push([key, value]); return this; },
        lte(key, value) { this.filters.push([key, value]); return this; },
        gte(key, value) { this.filters.push([key, value]); return this; },
        is(key, value) { this.filters.push([key, value]); return this; },
        or(value) { this.filters.push(["or", value]); return this; },
        order() { return this; }, limit() { return this; },
        maybeSingle() { this.single = true; return this; },
        then(resolve, reject) {
          calls.push({ table, filters: [...this.filters] });
          let data = [];
          if (table === "nursing_staff") data = [{ id: "staff-1", onboarding_status: "approved", approved_at: "2026-01-01", ward_id: "ward-legacy", employment_status: "active" }];
          else if (table === "nursing_staff_ward_assignments") data = assignment ? [{ ward_id: assignment, assignment_type: "primary" }] : [];
          else if (table === "staff_attendance") data = [attendanceRow || { check_in_at: "2026-12-22T01:00:00.000Z", check_out_at: null }];
          else if (table === "duty_rosters") {
            data = this.filters.some(([key]) => key === "duty_date" && this.filters.some(([filterKey]) => filterKey === "gte"))
              ? [{ id: "roster-1", status: "scheduled" }, { id: "roster-2", status: "off" }]
              : { shift_id: "shift-1", ward_id: "ward-1", status: "scheduled" };
          }
          else if (table === "shifts") data = [{ id: "shift-1", shift_name: "Morning", start_time: "07:00", end_time: "13:00" }];
          else if (table === "wards") data = { id: "ward-1", ward_name: "Medical Ward" };
          else if (table === "nursing_patient_assignments") data = [{ admission_id: "admission-1" }, { admission_id: "admission-2" }];
          else if (table === "nursing_handover_acknowledgements") data = [{ id: "ack-1" }];
          const error = table === "staff_attendance" ? attendanceError : null;
          return Promise.resolve({ data, error }).then(resolve, reject);
        }
      };
      return query;
    }
  };
  return { supabase, calls };
}

test("Staff Nurse overview reads hospital-scoped data and resolves primary ward without RPC", async () => {
  const { supabase, calls } = makeSupabase();
  const result = await getStaffNurseDashboardOverview({
    supabase, profile: { id: "user-1", role: "staff_nurse", is_active: true, hospital_id: "hospital-C" },
    now: new Date("2026-12-22T10:00:00.000Z")
  });
  assert.equal(result.linked, true);
  assert.equal(result.profile.value, "Verified");
  assert.equal(result.duty.value, "DUTY ASSIGNED");
  assert.equal(result.ward.value, "Medical Ward");
  assert.equal(result.weeklyDuty.value, 1);
  assert.equal(result.monthlyDuty.value, 1);
  assert.equal(result.assignedPatients.value, 2);
  assert.equal(result.pendingHandover.value, 1);
  assert.ok(calls.every(call => call.filters.some(([key, value]) => key === "hospital_id" && value === "hospital-C")));
  assert.ok(calls.some(call => call.table === "nursing_staff" && call.filters.some(([key, value]) => key === "user_id" && value === "user-1")));
});

test("Staff Nurse overview rejects unrelated roles before data access", async () => {
  const { supabase, calls } = makeSupabase();
  assert.equal(await getStaffNurseDashboardOverview({ supabase, profile: { id: "user-1", role: "ward_incharge", is_active: true, hospital_id: "hospital-C" } }), null);
  assert.equal(calls.length, 0);
});

test("Staff Nurse dashboard treats attendance query failure as a card-level unavailable state", async () => {
  const { supabase } = makeSupabase({ attendanceError: new Error("attendance unavailable") });
  const result = await getStaffNurseDashboardOverview({
    supabase, profile: { id: "user-1", role: "staff_nurse", is_active: true, hospital_id: "hospital-C" },
    now: new Date("2026-12-22T10:00:00.000Z")
  });
  assert.equal(result.linked, true);
  assert.equal(result.attendance.value, "Unavailable");
  assert.equal(result.duty.value, "DUTY ASSIGNED");
});

test("Staff Nurse dashboard does not carry an old open attendance entry into today's Checked In state", async () => {
  const { supabase } = makeSupabase({
    attendanceRow: { check_in_at: "2026-12-21T05:00:00.000Z", check_out_at: null }
  });
  const result = await getStaffNurseDashboardOverview({
    supabase,
    profile: { id: "user-1", role: "staff_nurse", is_active: true, hospital_id: "hospital-C" },
    now: new Date("2026-12-22T10:00:00.000Z")
  });
  assert.equal(result.attendance.value, "Previous Shift Open");
  assert.match(result.attendance.note, /previous attendance entry is still open/i);
});
