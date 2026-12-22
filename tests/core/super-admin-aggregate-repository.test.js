import test from "node:test";
import assert from "node:assert/strict";
import { fetchSuperAdminAggregateSummary } from "../../js/data/super-admin-aggregate-repository.js";
import { getSuperAdminAggregateSummary } from "../../js/application/use-cases/get-super-admin-aggregate-summary.js";

test("aggregate repository rejects a missing Supabase RPC adapter", async () => {
  await assert.rejects(
    fetchSuperAdminAggregateSummary({ supabase: null }),
    /Supabase RPC adapter is required/,
  );
  await assert.rejects(
    fetchSuperAdminAggregateSummary({ supabase: {} }),
    /Supabase RPC adapter is required/,
  );
});

test("aggregate repository propagates database errors without masking them", async () => {
  const databaseError = new Error("permission denied");
  const supabase = { async rpc() { return { data: null, error: databaseError }; } };
  await assert.rejects(
    fetchSuperAdminAggregateSummary({ supabase }),
    error => error === databaseError,
  );
});

test("aggregate repository rejects null, array and primitive RPC responses", async () => {
  for (const data of [null, [], "unexpected", 12]) {
    const supabase = { async rpc() { return { data, error: null }; } };
    await assert.rejects(
      fetchSuperAdminAggregateSummary({ supabase }),
      /aggregate summary response was invalid/,
    );
  }
});

test("aggregate repository returns object-shaped aggregate data unchanged", async () => {
  const payload = Object.freeze({
    patient_total: 4,
    nursing_staff_total: 8,
    today_present: 3,
    currently_working: 2,
    pending_approval: 1,
    completed_shifts: 5,
    department_patient_counts: [],
  });
  const supabase = { async rpc() { return { data: payload, error: null }; } };
  assert.equal(await fetchSuperAdminAggregateSummary({ supabase }), payload);
});

test("aggregate use case refuses an unassigned Super Admin before calling the database", async () => {
  let calls = 0;
  const supabase = { async rpc() { calls += 1; return { data: {}, error: null }; } };
  for (const profile of [
    null,
    {},
    { role: "super_admin", is_active: true },
    { role: "super_admin", is_active: false, hospital_id: "hospital-A" },
    { role: "hospital_admin", is_active: true, hospital_id: "hospital-A" },
  ]) {
    assert.equal(await getSuperAdminAggregateSummary({ supabase, profile }), null);
  }
  assert.equal(calls, 0);
});
