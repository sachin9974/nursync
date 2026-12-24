import test from "node:test";
import assert from "node:assert/strict";
import { getRoleDashboardOverview } from "../../js/application/use-cases/get-role-dashboard-overview.js";

function fakeSupabase(role) {
  const calls = [];
  const supabase = {
    from(table) {
      const query = {
        table, filters: [], selection: null,
        select(columns, options) { this.selection = { columns, options }; return this; },
        eq(key, value) { this.filters.push(["eq", key, value]); return this; },
        is(key, value) { this.filters.push(["is", key, value]); return this; },
        not(key, operator, value) { this.filters.push(["not", key, operator, value]); return this; },
        in(key, values) { this.filters.push(["in", key, values]); return this; },
        gte(key, value) { this.filters.push(["gte", key, value]); return this; },
        lt(key, value) { this.filters.push(["lt", key, value]); return this; },
        lte(key, value) { this.filters.push(["lte", key, value]); return this; },
        or(value) { this.filters.push(["or", value]); return this; },
        then(resolve, reject) {
          calls.push({ table, filters: [...this.filters], selection: this.selection });
          let response;
          if (table === "nursing_incharge_ward_assignments") {
            response = { data: [{ ward_id: "ward-1" }, { ward_id: "ward-1" }, { ward_id: "ward-2" }], error: null };
          } else if (table === "nursing_staff_ward_assignments") {
            response = { data: [{ nursing_staff_id: "staff-1" }, { nursing_staff_id: "staff-2" }], error: null };
          } else if (table === "nursing_staff" && this.selection?.options?.head) {
            const isPending = this.filters.some(([op, key]) => op === "in" && key === "onboarding_status");
            response = { count: isPending ? 3 : 18, error: null };
          } else if (table === "nursing_staff") {
            response = { data: [{ id: "staff-2" }, { id: "staff-3" }], error: null };
          } else if (table === "staff_attendance" && !this.selection?.options?.head) {
            const open = this.filters.some(([op, key, value]) => op === "is" && key === "check_out_at" && value === null);
            response = { data: open ? [{ nursing_staff_id: "staff-1" }, { nursing_staff_id: "staff-2" }] : [{ nursing_staff_id: "staff-1" }, { nursing_staff_id: "staff-1" }, { nursing_staff_id: "staff-3" }], error: null };
          } else if (table === "duty_rosters") {
            response = { data: [{ staff_id: "staff-1", status: "scheduled" }, { staff_id: "staff-1", status: "off" }, { staff_id: "staff-2", status: "scheduled" }], error: null };
          } else if (table === "nursing_patient_assignments") {
            response = { data: [{ admission_id: "admission-1", status: "active" }, { admission_id: "admission-2", status: "active" }], error: null };
          } else {
            const counts = {
              patients: 120, admissions: 16, departments: 5, wards: 9,
              staff_attendance: 4, nursing_role_requests: 2,
              user_invitations: 3, nursing_handover_alerts: 1
            };
            response = { count: counts[table] ?? 0, error: null };
          }
          return Promise.resolve(response).then(resolve, reject);
        }
      };
      return query;
    }
  };
  return { supabase, calls };
}

const profile = role => ({ id: "user-1", role, is_active: true, hospital_id: "hospital-A" });

test("Hospital Admin overview returns live hospital counts and pending workflow counts", async () => {
  const { supabase, calls } = fakeSupabase("hospital_admin");
  const result = await getRoleDashboardOverview({ supabase, profile: profile("hospital_admin"), now: new Date("2026-12-24T08:00:00Z") });
  assert.equal(result.metrics.find(item => item[0] === "Nursing Staff")[1], 18);
  assert.equal(result.metrics.find(item => item[0] === "Total Patients")[1], 120);
  assert.equal(result.metrics.find(item => item[0] === "Pending Role Requests")[1], 2);
  assert.equal(result.metrics.find(item => item[0] === "Pending Invitations")[1], 3);
  assert.ok(calls.length >= 10);
  assert.ok(calls.every(call => call.filters.some(([op, key, value]) => op === "eq" && key === "hospital_id" && value === "hospital-A")));
});

test("Deputy and Assistant Superintendent overviews include handover alerts", async () => {
  for (const role of ["deputy_superintendent", "assistant_nursing_superintendent"]) {
    const { supabase, calls } = fakeSupabase(role);
    const result = await getRoleDashboardOverview({ supabase, profile: profile(role), now: new Date("2026-12-24T08:00:00Z") });
    assert.equal(result.metrics.find(item => item[0] === "Open Handover Alerts")[1], 1);
    assert.ok(calls.every(call => call.filters.some(([op, key, value]) => op === "eq" && key === "hospital_id" && value === "hospital-A")));
  }
});

test("Ward Incharge overview is restricted to assigned wards and does not query attendance", async () => {
  const { supabase, calls } = fakeSupabase("ward_incharge");
  const result = await getRoleDashboardOverview({ supabase, profile: profile("ward_incharge"), now: new Date("2026-12-24T08:00:00Z") });
  assert.equal(result.metrics.find(item => item[0] === "Assigned Wards")[1], 2);
  assert.equal(result.metrics.find(item => item[0] === "Assigned Nursing Staff")[1], 3);
  assert.equal(result.metrics.find(item => item[0] === "Active Patients")[1], 16);
  assert.equal(result.metrics.find(item => item[0] === "Staff Scheduled Today")[1], 2);
  assert.equal(result.metrics.find(item => item[0] === "Patients Assigned to Staff")[1], 2);
  assert.ok(calls.every(call => call.table !== "staff_attendance"));
  const roster = calls.find(call => call.table === "duty_rosters");
  assert.ok(roster.filters.some(([op, key, values]) => op === "in" && key === "ward_id" && values.join(",") === "ward-1,ward-2"));
});

test("Role overview rejects inactive, unsupported and cross-role calls before querying", async () => {
  const { supabase, calls } = fakeSupabase("ward_incharge");
  assert.equal(await getRoleDashboardOverview({ supabase, profile: profile("staff_nurse") }), null);
  assert.equal(await getRoleDashboardOverview({ supabase, profile: { ...profile("ward_incharge"), is_active: false } }), null);
  assert.equal(await getRoleDashboardOverview({ supabase, profile: { ...profile("ward_incharge"), hospital_id: null } }), null);
  assert.equal(calls.length, 0);
});
