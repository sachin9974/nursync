import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../../supabase/migrations/20261222160000_harden_role_invitation_search_path.sql", import.meta.url),
  "utf8",
);

test("role invitation SECURITY DEFINER function uses an empty search_path", () => {
  assert.match(migration, /alter function public\.nms_create_role_invitation\(/i);
  assert.match(migration, /\)\s*set search_path\s*=\s*''/i);
  assert.match(migration, /all relation references in the function body are schema-qualified/i);
});
