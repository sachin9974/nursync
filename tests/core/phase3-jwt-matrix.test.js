import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const matrix = readFileSync(new URL("../../docs/verification/phase-3-jwt-test-matrix.md", import.meta.url), "utf8");

test("Phase 3 JWT matrix covers all eight approved database roles", () => {
  for (const role of [
    "super_admin", "hospital_admin", "hr_manager", "nursing_superintendent",
    "deputy_superintendent", "assistant_nursing_superintendent", "ward_incharge", "staff_nurse"
  ]) assert.match(matrix, new RegExp("\\b" + role + "\\b"));
  assert.match(matrix, /Hospital A and Hospital B/);
  assert.match(matrix, /Expected deny/);
  assert.match(matrix, /Storage/);
  assert.match(matrix, /invitation/i);
  assert.match(matrix, /Super Admin read-only cases/);
});

test("Phase 3 matrix forbids production fixture seeding", () => {
  assert.match(matrix, /Do not create test identities or seed rows in the production project/);
  assert.match(matrix, /synthetic names and documents only/i);
});
