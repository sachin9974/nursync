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


test("HR approval assigns the permanent Employee ID through the service-role client", () => {
  const approval = source.slice(source.indexOf('if (decision === "approved") {', source.indexOf("// Compare-and-set the review state")));
  assert.match(approval, /adminClient\.rpc\(\s*"nms_try_assign_permanent_employee_id"/);
  assert.match(approval, /if\s*\(idAssignmentError\s*\|\|\s*idAssigned\s*!==\s*true\)/);
  assert.match(approval, /\.eq\("onboarding_status",\s*"approved"\)/);
  assert.match(approval, /\.eq\("approved_by",\s*authData\.user\.id\)/);
});

test("Failed permanent ID assignment restores the prior HR review state or reports reconciliation", () => {
  assert.match(source, /onboarding_status:\s*staff\.onboarding_status/);
  assert.match(source, /code:\s*"PERMANENT_EMPLOYEE_ID_ASSIGNMENT_FAILED"/);
  assert.match(source, /code:\s*"APPROVAL_ID_ASSIGNMENT_RECONCILIATION_REQUIRED"/);
  assert.match(source, /permanent_employee_id_assigned:\s*decision\s*===\s*"approved"/);
});
