import test from "node:test";
import assert from "node:assert/strict";
import { getHrDashboardOverview } from "../../js/application/use-cases/get-hr-dashboard-overview.js";

function createSupabase(counts = [12, 10, 2, 8, 3]) {
  const queries = [];
  const supabase = {
    from(table) {
      const query = {
        table,
        filters: [],
        select(columns, options) { this.selection = { columns, options }; return this; },
        eq(column, value) { this.filters.push([column, value]); return this; },
        in(column, values) { this.filters.push([column, values]); return this; },
        neq(column, value) { this.filters.push([column, value]); return this; },
        then(resolve, reject) {
          queries.push({ table: this.table, filters: [...this.filters] });
          return Promise.resolve({ count: counts[queries.length - 1], error: null }).then(resolve, reject);
        }
      };
      return query;
    }
  };
  return { supabase, queries };
}

test("HR overview returns aggregate counts through hospital-scoped data adapter", async () => {
  const { supabase, queries } = createSupabase();
  const result = await getHrDashboardOverview({
    supabase,
    profile: { role: "hr_manager", is_active: true, hospital_id: "hospital-A" }
  });
  assert.deepEqual(result, {
    totalStaffRecords: 12,
    activeStaff: 10,
    pendingProfileReviews: 2,
    approvedProfiles: 8,
    documentsToVerify: 3
  });
  assert.equal(queries.length, 5);
  assert.ok(queries.every(query => query.filters.some(([key, value]) => key === "hospital_id" && value === "hospital-A")));
});

test("HR overview does not query for another role or inactive profile", async () => {
  const { supabase, queries } = createSupabase();
  assert.equal(await getHrDashboardOverview({ supabase, profile: { role: "hospital_admin", is_active: true, hospital_id: "hospital-A" } }), null);
  assert.equal(await getHrDashboardOverview({ supabase, profile: { role: "hr_manager", is_active: false, hospital_id: "hospital-A" } }), null);
  assert.equal(queries.length, 0);
});

test("HR overview fails closed when hospital scope is missing", async () => {
  const { supabase, queries } = createSupabase();
  assert.equal(await getHrDashboardOverview({ supabase, profile: { role: "hr_manager", is_active: true, hospital_id: null } }), null);
  assert.equal(queries.length, 0);
});
