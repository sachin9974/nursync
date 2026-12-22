import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../../supabase/migrations/20261222124000_atomic_reserved_employee_id_link.sql", import.meta.url),
  "utf8",
);
const edgeFunction = await readFile(
  new URL("../../supabase/functions/hr-link-reserved-employee-id/index.ts", import.meta.url),
  "utf8",
);

test("reserved Employee ID linking is implemented as one locked database transaction", () => {
  assert.match(migration, /FUNCTION public\.nms_link_reserved_employee_id\(/);
  assert.match(migration, /SECURITY DEFINER/);
  assert.match(migration, /staff_id_reservations[\s\S]*?FOR UPDATE/);
  assert.match(migration, /nursing_staff[\s\S]*?FOR UPDATE/);
  assert.match(migration, /UPDATE public\.nursing_staff/);
  assert.match(migration, /UPDATE public\.staff_id_reservations/);
  assert.match(migration, /RAISE EXCEPTION[\s\S]*?no changes were committed/i);
});

test("atomic Employee ID RPC is executable only by service_role", () => {
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.nms_link_reserved_employee_id\(uuid, uuid, uuid, uuid\)[\s\S]*?FROM PUBLIC, anon, authenticated/i);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.nms_link_reserved_employee_id\(uuid, uuid, uuid, uuid\)[\s\S]*?TO service_role/i);
});

test("HR linking Edge Function delegates both writes to the atomic RPC", () => {
  assert.match(edgeFunction, /admin\.rpc\([\s\S]*?"nms_link_reserved_employee_id"/);
  assert.doesNotMatch(edgeFunction, /\.from\("nursing_staff"\)[\s\S]{0,400}\.update\(/);
  assert.doesNotMatch(edgeFunction, /\.from\("staff_id_reservations"\)[\s\S]{0,400}\.update\(/);
});

test("temporary Employee ID validation block is complete and the migration has one function body", () => {
  assert.equal((migration.match(/CREATE OR REPLACE FUNCTION public\.nms_link_reserved_employee_id\(/g) || []).length, 1);
  assert.equal((migration.match(/\$function\$/g) || []).length, 2);
  assert.ok(migration.includes("IF v_reservation.temp_employee_id !~ '^TEMP-NUR-[A-Z0-9]+-[0-9]{2}-[0-9]{4}$' THEN"));
  assert.ok(migration.includes("RAISE EXCEPTION 'Reservation contains an invalid Temporary Employee ID'\n      USING ERRCODE = '23514';\n  END IF;"));
  assert.doesNotMatch(migration, /^\s*THEN\s*$/m);
  assert.match(migration.trimEnd(), /TO service_role;$/);
});
