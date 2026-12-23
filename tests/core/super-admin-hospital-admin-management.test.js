import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../../supabase/functions/super-admin-manage-hospital-admin/index.ts", import.meta.url), "utf8");

test("Hospital Admin management cannot create Auth accounts outside invitation acceptance", () => {
  assert.doesNotMatch(source, /auth\.admin\.createUser/);
  assert.doesNotMatch(source, /temporary_password/);
  assert.match(source, /action === "create" \|\| action === "replace"/);
  assert.match(source, /INVITATION_REQUIRED/);
  assert.match(source, /\}, 410\)/);
});

test("Hospital Admin management retains only existing-account actions", () => {
  for (const action of ["list", "set_email", "reset_password", "deactivate"]) {
    assert.ok(source.includes(`action === "${action}"`), `missing existing-account action: ${action}`);
  }
});
