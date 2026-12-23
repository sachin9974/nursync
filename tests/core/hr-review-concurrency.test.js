import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const sourcePath = fileURLToPath(new URL("../../supabase/functions/hr-review-staff-profile/index.ts", import.meta.url));
const source = readFileSync(sourcePath, "utf8");

test("HR profile review uses a tenant-scoped compare-and-set update", () => {
  const reviewSection = source.slice(source.indexOf("// Compare-and-set the review state"));
  const update = reviewSection.match(/\.from\("nursing_staff"\)[\s\S]*?\.maybeSingle\(\)/)?.[0] || "";
  assert.match(update, /\.update\(update\)/);
  assert.match(update, /\.eq\("id",\s*staffId\)/);
  assert.match(update, /\.eq\("hospital_id",\s*profile\.hospital_id\)/);
  assert.match(update, /\.in\("onboarding_status",\s*\["submitted",\s*"under_review"\]\)/);
  assert.match(update, /\.select\("id"\)[\s\S]*?\.maybeSingle\(\)/);
});

test("A stale concurrent HR review is rejected with HTTP 409", () => {
  assert.match(source, /if\s*\(!updatedStaff\)\s*\{[\s\S]*?\},\s*409\s*\)/);
});
