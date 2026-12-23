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
  assert.match(draft, /revoke all privileges on all sequences in schema public from anon/i);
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

test("direct browser execution is removed from trigger-only helpers", () => {
  assert.match(draft, /revoke execute on function public\.nms_is_operational_manager\(\)[\s\S]*?from anon/i);
  for (const name of [
    "nms_set_handover_alert_timestamps",
    "nms_touch_handover_updated_at",
    "nms_update_staff_timestamp",
  ]) {
    assert.match(
      draft,
      new RegExp("revoke all on function public\\." + name + "\\(\\)[\\s\\S]*?from public, anon, authenticated", "i"),
    );
  }
  assert.match(validation, /anon can directly execute nms_is_operational_manager/i);
  assert.match(validation, /trigger-only function remains directly executable/i);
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
    assert.match(
      draft,
      new RegExp("alter default privileges for role " + owner + "[\\s\\S]*?revoke execute on functions from public", "i"),
    );
  }
});

test("staging validation checks existing grants and future default ACLs without mutation", () => {
  assert.match(validation, /has_table_privilege\('anon'/i);
  assert.ok(validation.includes("has_sequence_privilege('anon'"));
  assert.match(validation, /a\.grantee = 0[\s\S]*?d\.defaclobjtype = 'f'[\s\S]*?a\.privilege_type = 'EXECUTE'/i);
  assert.match(validation, /has_table_privilege\('authenticated'/i);
  assert.match(validation, /pg_default_acl/i);
  assert.match(validation, /aclexplode/i);
  assert.match(validation, /raise exception 'FAIL/i);
  assert.match(validation, /Manual regression checks remain mandatory/i);
  assert.doesNotMatch(validation, /^\s*(grant|revoke|alter default privileges|create policy|drop policy)\b/im);
});

test("future function defaults revoke PUBLIC EXECUTE and validate sequence access", () => {
  const postgresDefaults = draft.slice(
    draft.indexOf("alter default privileges for role postgres"),
    draft.indexOf("alter default privileges for role supabase_admin"),
  );
  const supabaseDefaults = draft.slice(draft.indexOf("alter default privileges for role supabase_admin"));
  assert.ok(postgresDefaults.includes("revoke execute on functions from public;"));
  assert.ok(supabaseDefaults.includes("revoke execute on functions from public;"));
  const postgresPublicRevoke = postgresDefaults.lastIndexOf("revoke execute on functions from public;");
  const supabasePublicRevoke = supabaseDefaults.lastIndexOf("revoke execute on functions from public;");
  assert.ok(!postgresDefaults.slice(postgresDefaults.lastIndexOf("alter default privileges for role postgres", postgresPublicRevoke), postgresPublicRevoke).includes("in schema public"));
  assert.ok(!supabaseDefaults.slice(supabaseDefaults.lastIndexOf("alter default privileges for role supabase_admin", supabasePublicRevoke), supabasePublicRevoke).includes("in schema public"));
  assert.ok(draft.includes("revoke all privileges on all sequences in schema public from anon;"));
  assert.ok(validation.includes("has_sequence_privilege('anon'"));
  assert.ok(validation.includes("d.defaclnamespace = 0"));
  assert.ok(validation.includes("acldefault('f', owner.oid)"));
  assert.ok(validation.includes("COALESCE(d.defaclacl, acldefault('f', owner.oid))"));
  assert.ok(validation.includes("global default PUBLIC EXECUTE remains"));
  assert.ok(validation.includes("a.grantee = 0"));
  assert.ok(validation.includes("d.defaclobjtype = 'f'"));
  assert.ok(validation.includes("a.privilege_type = 'EXECUTE'"));
});
