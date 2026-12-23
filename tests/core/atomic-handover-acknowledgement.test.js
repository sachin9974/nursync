import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../../supabase/migrations/20261222130000_atomic_handover_acknowledgement.sql", import.meta.url),
  "utf8",
);
const repository = await readFile(
  new URL("../../js/data/nursing-handover-repository.js", import.meta.url),
  "utf8",
);

test("handover acknowledgement and status transition share one locked transaction", () => {
  assert.match(migration, /FUNCTION public\.nms_acknowledge_nursing_handover\(/);
  assert.match(migration, /auth\.uid\(\)/);
  assert.ok(migration.includes("nursing_handovers"));
  assert.ok(migration.includes("FOR UPDATE"));
  assert.ok(migration.includes("This patient handover has already been acknowledged"));
  assert.match(migration, /INSERT INTO public\.nursing_handover_acknowledgements/);
  assert.match(migration, /UPDATE public\.nursing_handover_patients/);
  assert.match(migration, /UPDATE public\.nursing_handover_ward/);
  assert.match(migration, /UPDATE public\.nursing_handovers/);
  assert.match(migration, /nursing_handover_one_ward_ack_per_handover/);
});

test("handover RPC requires exactly one active linked Staff Nurse record", () => {
  assert.match(migration, /count\(\*\)::integer[\s\S]*?INTO v_staff_count/);
  assert.match(migration, /IF v_staff_count <> 1 THEN[\s\S]*?Exactly one active linked Staff Nurse record is required/i);
  assert.match(migration, /WHERE user_id = v_user_id[\s\S]*?AND hospital_id = v_profile\.hospital_id[\s\S]*?AND employment_status = 'active'/);
});

test("handover acknowledgement RPC is restricted to authenticated callers", () => {
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.nms_acknowledge_nursing_handover\(uuid, text, uuid, text\)[\s\S]*?FROM PUBLIC, anon/i);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.nms_acknowledge_nursing_handover\(uuid, text, uuid, text\)[\s\S]*?TO authenticated/i);
});

test("client repository delegates acknowledgement persistence to the RPC", () => {
  assert.match(repository, /rpc\("nms_acknowledge_nursing_handover"/);
  assert.doesNotMatch(repository, /from\("nursing_handover_acknowledgements"\)\.insert/);
});


test("handover RPC rejects duplicate patient acknowledgements and counts distinct patient rows", () => {
  assert.match(migration, /This patient handover has already been acknowledged/i);
  assert.ok(migration.includes("scope_type = 'patient'"));
  assert.ok(migration.includes("handover_patient_id = v_patient_id"));
  assert.ok(migration.includes("count(DISTINCT handover_patient_id)"));
  assert.ok(migration.includes("nursing_handovers"));
  assert.ok(migration.includes("FOR UPDATE"));
  assert.ok(migration.includes("This patient handover has already been acknowledged"));
});
