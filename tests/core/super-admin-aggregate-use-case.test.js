import test from "node:test";
import assert from "node:assert/strict";
import { getSuperAdminAggregateSummary } from "../../js/application/use-cases/get-super-admin-aggregate-summary.js";

test("Super Admin summary sends local calendar-day bounds to only the aggregate RPC", async () => {
  const previousTimezone = process.env.TZ;
  process.env.TZ = "Asia/Kolkata";
  try {
    let call;
    const supabase = { async rpc(name, args) {
      call = { name, args };
      return { data: { patient_total: 5 }, error: null };
    }};
    const result = await getSuperAdminAggregateSummary({
      supabase,
      profile: { role: "super_admin", is_active: true, hospital_id: "hospital-A" },
      now: new Date("2026-12-22T10:00:00+05:30")
    });
    assert.deepEqual(result, { patient_total: 5 });
    assert.equal(call.name, "nms_super_admin_aggregate_summary");
    assert.deepEqual(Object.keys(call.args).sort(), ["p_day_end", "p_day_start"]);
    assert.equal(new Date(call.args.p_day_start).toISOString(), "2026-12-21T18:30:00.000Z");
    assert.equal(new Date(call.args.p_day_end).toISOString(), "2026-12-22T18:30:00.000Z");
  } finally {
    if (previousTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimezone;
  }
});

test("Super Admin summary does not run for another or inactive role", async () => {
  let calls = 0;
  const supabase = { async rpc() { calls += 1; return { data: {}, error: null }; } };
  assert.equal(await getSuperAdminAggregateSummary({ supabase, profile: { role: "hr_manager", is_active: true, hospital_id: "hospital-A" } }), null);
  assert.equal(await getSuperAdminAggregateSummary({ supabase, profile: { role: "super_admin", is_active: false, hospital_id: "hospital-A" } }), null);
  assert.equal(calls, 0);
});
