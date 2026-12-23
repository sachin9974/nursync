import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../../supabase/migrations/20261223130000_restrict_permanent_employee_id_assignment_rpc.sql", import.meta.url),
  "utf8",
);
const definition = await readFile(
  new URL("../../supabase/migrations/20261219204610_harden_employee_id_and_document_approval.sql", import.meta.url),
  "utf8",
);

test("permanent Employee ID assignment is service-role only", () => {
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.nms_try_assign_permanent_employee_id\(uuid\)\s+FROM PUBLIC, anon, authenticated/i);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.nms_try_assign_permanent_employee_id\(uuid\)\s+TO service_role/i);
  assert.match(definition, /CREATE OR REPLACE FUNCTION public\.nms_try_assign_permanent_employee_id\(p_staff_id uuid\)[\s\S]*?SECURITY DEFINER/i);
});
