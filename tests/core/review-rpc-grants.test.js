import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../../supabase/migrations/20261223123000_harden_attendance_and_document_review_rpc_grants.sql", import.meta.url),
  "utf8",
);
const sourceMigration = await readFile(
  new URL("../../supabase/migrations/20261219203714_restrict_super_admin_to_read_only.sql", import.meta.url),
  "utf8",
);

test("attendance review RPC is executable only by authenticated sessions", () => {
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.nms_attendance_review\(uuid, text, text\)\s+FROM PUBLIC, anon/i);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.nms_attendance_review\(uuid, text, text\)\s+TO authenticated/i);
  assert.match(sourceMigration, /nms_is_operational_manager\(\)/);
});

test("staff document review RPC is executable only by authenticated sessions", () => {
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.nms_review_staff_document\(uuid, text, text\)\s+FROM PUBLIC, anon/i);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.nms_review_staff_document\(uuid, text, text\)\s+TO authenticated/i);
  assert.match(sourceMigration, /nms_role\(\) NOT IN \('hr_manager', 'hospital_admin'\)/);
});
