import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const draft = await readFile(
  new URL("../../architecture/drafts/DATABASE-GRANT-LEAST-PRIVILEGE-DRAFT.sql", import.meta.url),
  "utf8",
);
const validation = await readFile(
  new URL("../../architecture/drafts/DATABASE-GRANT-LEAST-PRIVILEGE-VALIDATION.sql", import.meta.url),
  "utf8",
);

test("database grant draft removes all anonymous table privileges", () => {
  assert.match(draft, /revoke all privileges on all tables in schema public from anon/i);
});

test("database grant draft removes RLS-bypassing and schema-mutating browser privileges", () => {
  assert.match(
    draft,
    /revoke truncate,\s*trigger,\s*references,\s*maintain\s+on all tables in schema public\s+from anon, authenticated/i,
  );
});

test("service-only tables remain inaccessible to browser roles", () => {
  assert.match(draft, /public\.notification_outbox[\s\S]*?public\.staff_id_reservations[\s\S]*?public\.user_invitations[\s\S]*?from anon, authenticated/i);
});

test("draft preserves authenticated CRUD pending RLS regression tests", () => {
  assert.match(draft, /CRUD (?:access )?remains subject to RLS/i);
  assert.match(draft, /does not itself make Super Admin aggregate-only/i);
  assert.match(draft, /DO NOT APPLY TO PRODUCTION/i);
});

test("future-object defaults are hardened for both observed object creators", () => {
  for (const owner of ["postgres", "supabase_admin"]) {
    assert.match(draft, new RegExp("alter default privileges for role " + owner + "[\\s\\S]*?revoke all privileges on tables from anon", "i"));
    assert.match(draft, new RegExp("alter default privileges for role " + owner + "[\\s\\S]*?revoke all privileges on sequences from anon", "i"));
    assert.match(draft, new RegExp("alter default privileges for role " + owner + "[\\s\\S]*?revoke all privileges on functions from anon", "i"));
    assert.match(
      draft,
      new RegExp("alter default privileges for role " + owner + "[\\s\\S]*?revoke truncate, trigger, references, maintain on tables from authenticated", "i"),
    );
  }
});

test("staging validation checks existing grants and future default ACLs without mutation", () => {
  assert.match(validation, /has_table_privilege\('anon'/i);
  assert.match(validation, /has_table_privilege\('authenticated'/i);
  assert.match(validation, /pg_default_acl/i);
  assert.match(validation, /aclexplode/i);
  assert.match(validation, /raise exception 'FAIL/i);
  assert.match(validation, /Manual regression checks remain mandatory/i);
  assert.doesNotMatch(validation, /^\s*(grant|revoke|alter default privileges|create policy|drop policy)\b/im);
});
