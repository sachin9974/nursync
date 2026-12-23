import test from "node:test";
import assert from "node:assert/strict";
import { getStaffNurseDashboardOverview } from "../../js/application/use-cases/get-staff-nurse-dashboard-overview.js";

function makeSupabase() {
  const calls = [];
  const supabase = {
    from(table) {
      const query = {
        table, filters: [],
        select() { return this; },
        eq(key, value) { this.filters.push([key, value]); return this; },
        maybeSingle() { this.single = true; return this; },
        order() { return this; },
        limit() { return this; },
        then(resolve, reject) {
          calls.push({ table, filters: [...this.filters] });
          let response;
          if (table === "nursing_staff") response = { data: { id: "staff-1", onboarding_status: "approved", approved_at: "2026-01-01", ward_id: "ward-1" }, error: null };
          else if (table === "staff_attendance") response = { data: [{ check_in_at: "2026-12-22T01:00:00.000Z", check_out_at: null }], error: null };
          else if (table === "duty_rosters") response = { data: { shift_id: "shift-1", ward_id: "ward-1", status: "scheduled" }, error: null };
          else response = { data: [{ id: "shift-1", shift_name: "Morning", start_time: "07:00", end_time: "13:00" }], error: null };
          return Promise.resolve(response).then(resolve, reject);
        }
      };
      return query;
    },
    async rpc(name) {
      calls.push({ rpc: name });
      return { data: [{ ward_id: "ward-1", ward_name: "Medical Ward", assignment_source: "permanent_assignment" }], error: null };
    }
  };
  return { supabase, calls };
}

test("Staff Nurse overview reads only the logged-in user's hospital-scoped records", async () => {
  const { supabase, calls } = makeSupabase();
  const result = await getStaffNurseDashboardOverview({
    supabase,
    profile: { id: "user-1", role: "staff_nurse", is_active: true, hospital_id: "hospital-C" },
    now: new Date("2026-12-22T10:00:00.000Z")
  });
  assert.equal(result.linked, true);
  assert.equal(result.profile.value, "Verified");
  assert.equal(result.duty.value, "Duty Assigned");
  assert.equal(result.ward.value, "Medical Ward");
  assert.ok(calls.filter(call => call.table).every(call => call.filters.some(([key, value]) => key === "hospital_id" && value === "hospital-C")));
  assert.ok(calls.some(call => call.table === "nursing_staff" && call.filters.some(([key, value]) => key === "user_id" && value === "user-1")));
});

test("Staff Nurse overview rejects unrelated roles before data access", async () => {
  const { supabase, calls } = makeSupabase();
  assert.equal(await getStaffNurseDashboardOverview({ supabase, profile: { id: "user-1", role: "ward_incharge", is_active: true, hospital_id: "hospital-C" } }), null);
  assert.equal(calls.length, 0);
});
