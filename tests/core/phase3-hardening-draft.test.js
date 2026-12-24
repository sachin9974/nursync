import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const draft = readFileSync(new URL("../../supabase/drafts/phase3-tenant-hardening-candidate.sql", import.meta.url), "utf8");

test("tenant hardening candidate is explicitly draft-only and fail-closed", () => {
  assert.match(draft, /DRAFT ONLY/);
  assert.match(draft, /NEVER paste\/run this against production/);
  assert.match(draft, /profiles WHERE hospital_id IS NULL/);
  assert.match(draft, /ALTER COLUMN hospital_id SET NOT NULL/);
  assert.match(draft, /REVOKE ALL PRIVILEGES/);
});

test("candidate revokes anonymous grants only on the eight audited tables", () => {
  const tables = draft.match(/public\.(?:nursing_beds|nursing_buildings|nursing_floors|nursing_rooms|nursing_staff_ward_assignments|staff_document_types|staff_documents|staff_employment_history)/g) ?? [];
  assert.equal(new Set(tables).size, 8);
  assert.match(draft, /FROM anon;/);
  assert.doesNotMatch(draft, /FROM authenticated|FROM service_role/i);
});
