import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const draft = await readFile(
  new URL("../../architecture/drafts/DATABASE-GRANT-LEAST-PRIVILEGE-DRAFT.sql", import.meta.url),
  "utf8",
);

test("database grant draft removes all anonymous table privileges", () => {
  assert.match(draft, /revoke all privileges on all tables in schema public from anon/i);
});

test("database grant draft removes RLS-bypassing and schema-mutating browser privileges", () => {
  assert.match(draft, /revoke truncate,\s*trigger,\s*references\s+on all tables in schema public\s+from anon, authenticated/i);
});

test("service-only tables remain inaccessible to browser roles", () => {
  assert.match(draft, /public\.notification_outbox[\s\S]*?public\.staff_id_reservations[\s\S]*?public\.user_invitations[\s\S]*?from anon, authenticated/i);
});

test("draft preserves authenticated CRUD pending RLS regression tests", () => {
  assert.match(draft, /Authenticated CRUD grants remain subject to RLS/i);
  assert.match(draft, /does not itself make Super Admin aggregate-only/i);
  assert.match(draft, /DO NOT APPLY TO PRODUCTION/i);
});
