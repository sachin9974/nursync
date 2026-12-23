import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(
  new URL("../../supabase/functions/staff-submit-onboarding/index.ts", import.meta.url),
  "utf8",
);

test("staff onboarding submit repeats the allowed-state guard in the atomic update", () => {
  assert.match(
    source,
    /\.or\("onboarding_status\.is\.null,onboarding_status\.in\.\(id_assigned,profile_in_progress,correction_required\)"\)/,
  );
  assert.match(source, /\.select\("id"\)\s*\.maybeSingle\(\)/);
});

test("stale onboarding submissions return a conflict instead of reporting success", () => {
  assert.match(source, /if\s*\(!updatedStaff\)\s*\{[\s\S]*?\},\s*409\s*\)/);
  assert.match(source, /Your profile status changed while submitting/);
});
