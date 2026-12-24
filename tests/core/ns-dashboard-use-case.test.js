import test from "node:test";
import assert from "node:assert/strict";
import { getNsDashboardOverview } from "../../js/application/use-cases/get-ns-dashboard-overview.js";

function fakeSupabase() {
  const calls = [];
  const supabase = {
    from(table) {
      const q = {
        table, filters: [],
        select(columns, options) { this.selection = { columns, options }; return this; },
        eq(column, value) { this.filters.push([column, value]); return this; },
        gte(column, value) { this.filters.push([column, value]); return this; },
        lt(column, value) { this.filters.push([column, value]); return this; },
        is(column, value) { this.filters.push([column, value]); return this; },
        not(column, operator, value) { this.filters.push(["not", column, operator, value]); return this; },
        then(resolve, reject) {
          calls.push({ table: this.table, filters: [...this.filters], selection: this.selection });
          let response;
          if (this.table === "staff_attendance" && !this.selection?.options?.head) {
            const openOnly = this.filters.some(([key, value]) => key === "check_out_at" && value === null);
            response = openOnly
              ? { data: [{ nursing_staff_id: "n1" }, { nursing_staff_id: "n2" }], error: null }
              : { data: [{ nursing_staff_id: "n1", check_out_at: null }, { nursing_staff_id: "n1", check_out_at: "done" }, { nursing_staff_id: "n2", check_out_at: null }], error: null };
          } else {
            response = {
              count: ({ nursing_staff: 6, departments: 3, wards: 4, staff_attendance: 1, nursing_handover_acknowledgements: 2 })[this.table],
              error: null
            };
          }
          return Promise.resolve(response).then(resolve, reject);
        }
      };
      return q;
    }
  };
  return { supabase, calls };
}

test("NS overview uses hospital-scoped aggregate queries", async () => {
  const { supabase, calls } = fakeSupabase();
  const result = await getNsDashboardOverview({
    supabase,
    profile: { role: "nursing_superintendent", is_active: true, hospital_id: "hospital-B" },
    now: new Date("2026-12-22T10:00:00Z")
  });
  assert.equal(result.metrics[0][1], 6);
  assert.equal(result.metrics[3][1], 2);
  assert.equal(result.metrics[4][1], 2);
  assert.equal(result.metrics[5][1], 1);
  assert.equal(result.metrics[6][1], 2);
  assert.equal(calls.length, 7);
  assert.ok(calls.every(call => call.filters.some(([key, value]) => key === "hospital_id" && value === "hospital-B")));
});

test("NS overview does not query for a different role or inactive profile", async () => {
  const { supabase, calls } = fakeSupabase();
  assert.equal(await getNsDashboardOverview({ supabase, profile: { role: "hr_manager", is_active: true, hospital_id: "hospital-B" } }), null);
  assert.equal(await getNsDashboardOverview({ supabase, profile: { role: "nursing_superintendent", is_active: false, hospital_id: "hospital-B" } }), null);
  assert.equal(calls.length, 0);
});
