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
        then(resolve, reject) {
          calls.push({ table: this.table, filters: [...this.filters] });
          const response = this.table === "staff_attendance"
            ? { data: [{ nursing_staff_id: "n1", check_out_at: null }, { nursing_staff_id: "n1", check_out_at: "done" }, { nursing_staff_id: "n2", check_out_at: null }], error: null }
            : { count: ({ nursing_staff: 6, departments: 3, wards: 4 })[this.table], error: null };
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
  assert.equal(calls.length, 4);
  assert.ok(calls.every(call => call.filters.some(([key, value]) => key === "hospital_id" && value === "hospital-B")));
});

test("NS overview does not query for a different role or inactive profile", async () => {
  const { supabase, calls } = fakeSupabase();
  assert.equal(await getNsDashboardOverview({ supabase, profile: { role: "hr_manager", is_active: true, hospital_id: "hospital-B" } }), null);
  assert.equal(await getNsDashboardOverview({ supabase, profile: { role: "nursing_superintendent", is_active: false, hospital_id: "hospital-B" } }), null);
  assert.equal(calls.length, 0);
});
