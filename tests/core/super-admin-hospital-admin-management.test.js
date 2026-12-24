import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../../supabase/functions/super-admin-manage-hospital-admin/index.ts", import.meta.url), "utf8");

test("Super Admin UI creates Hospital Admin through the verified invitation workflow", async () => {
  const actions = readFileSync(new URL("../../js/features/dashboard/account-form-actions.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../../dashboard.html", import.meta.url), "utf8");
  assert.match(actions, /invokeFunction\("provision-hospital-role",\s*\{[\s\S]*?target_role:\s*"hospital_admin"/);
  assert.match(actions, /verification_reference:\s*verificationReference/);
  assert.doesNotMatch(actions, /temporary_password|action:\s*"create"/);
  assert.match(html, /id="ha-verification-reference"/);
  assert.doesNotMatch(html, /id="ha-password"/);
});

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

test("Hospital Admin email update confirms a scoped profile row and reports failed rollback", () => {
  assert.match(source, /\.eq\("role",\s*"hospital_admin"\)[\s\S]*?\.eq\("hospital_id",\s*actor\.hospital_id\)[\s\S]*?\.eq\("is_active",\s*true\)[\s\S]*?\.select\("id"\)[\s\S]*?\.maybeSingle\(\)/);
  assert.match(source, /if \(profileUpdateError \|\| !updatedProfile\)/);
  assert.match(source, /rollbackError\s*\?\s*"Profile email update failed and Auth email rollback also failed/);
});

test("Hospital Admin deactivation is conditional and fails closed if Auth blocking fails", () => {
  assert.match(source, /\.eq\("is_active",\s*true\)[\s\S]*?\.select\("id"\)[\s\S]*?\.maybeSingle\(\)/);
  assert.match(source, /if \(!deactivatedProfile\)[\s\S]*?return reply\([\s\S]*?409\)/);
  assert.match(source, /DEACTIVATED_AUTH_BLOCK_FAILED/);
  assert.doesNotMatch(source, /\.update\(\{\s*is_active:\s*true\s*\}\)/);
});
