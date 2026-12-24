import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("../../supabase/tests/phase3_security_contracts.sql", import.meta.url), "utf8");

test("Phase 3 Supabase contract harness is read-only", () => {
  assert.match(sql, /DO \$nursync_security_contract\$/);
  assert.doesNotMatch(sql, /\b(?:INSERT|UPDATE|DELETE|TRUNCATE|ALTER|CREATE|DROP|GRANT|REVOKE)\s+(?:INTO\s+)?/i);
  assert.match(sql, /profiles\.hospital_id is nullable/);
  assert.match(sql, /anonymous table grants remain/);
  assert.match(sql, /SECURITY DEFINER functions are executable by anon/);
  assert.match(sql, /Super Admin aggregate RPC lacks auth\/role\/hospital binding/);
});

test("Phase 3 role contract uses the database approved Nursing Supervisor mapping", () => {
  const roles = readFileSync(new URL("../../docs/security/roles.md", import.meta.url), "utf8");
  assert.match(roles, /Nursing Supervisor \(database role: \x60assistant_nursing_superintendent\x60\)/);
  assert.doesNotMatch(roles, /^\| Nursing Supervisor \|/m);
});
