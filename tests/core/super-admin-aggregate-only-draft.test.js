import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const draft = await readFile(
  new URL("../../architecture/drafts/SUPER-ADMIN-AGGREGATE-ONLY-DRAFT.sql", import.meta.url),
  "utf8",
);
const validation = await readFile(
  new URL("../../architecture/drafts/SUPER-ADMIN-AGGREGATE-ONLY-VALIDATION.sql", import.meta.url),
  "utf8",
);
const superAdminOverview = await readFile(
  new URL("../../js/features/dashboard/super-admin-overview.js", import.meta.url),
  "utf8",
);
const superAdminAggregateRepository = await readFile(
  new URL("../../js/data/super-admin-aggregate-repository.js", import.meta.url),
  "utf8",
);
const superAdminAdminFunction = await readFile(
  new URL("../../supabase/functions/super-admin-manage-hospital-admin/index.ts", import.meta.url),
  "utf8",
);
const roleMenuConfig = await readFile(
  new URL("../../js/components/role-menu-config.js", import.meta.url),
  "utf8",
);
const releaseGateStatus = await readFile(
  new URL("../../architecture/RELEASE-GATE-STATUS-2026-12-22.md", import.meta.url),
  "utf8",
);

const managerFunction = draft.match(/create or replace function public\.nms_is_manager\(\)[\s\S]*?\$function\$;/i)?.[0] ?? "";
const clinicalFunction = draft.match(/create or replace function public\.nms_is_clinical_leader\(\)[\s\S]*?\$function\$;/i)?.[0] ?? "";

test("Super Admin is excluded from both broad role helper functions", () => {
  assert.ok(managerFunction, "manager helper replacement must be present");
  assert.ok(clinicalFunction, "clinical-leader helper replacement must be present");
  assert.doesNotMatch(managerFunction, /super_admin/i);
  assert.doesNotMatch(clinicalFunction, /super_admin/i);
  for (const role of ["hospital_admin", "nursing_superintendent", "deputy_superintendent", "assistant_nursing_superintendent"]) {
    assert.ok(managerFunction.includes(role), "manager helper must preserve " + role);
    assert.ok(clinicalFunction.includes(role), "clinical helper must preserve " + role);
  }
});

test("explicit Super Admin patient-row policy is removed", () => {
  assert.match(draft, /drop policy if exists "NMS super admin read assigned hospital patients"\s+on public\.patients/i);
});

test("Super Admin is excluded from sensitive document and storage policy paths", () => {
  assert.match(draft, /create policy "NMS HR read hospital documents"[\s\S]*?array\['hr_manager'::text, 'hospital_admin'::text\]/i);
  assert.match(draft, /create policy "NMS HR view hospital documents"[\s\S]*?array\['hr_manager'::text, 'hospital_admin'::text\]/i);
  for (const policy of [
    "NMS staff view own documents",
    "NMS authorized users view attendance photos",
    "NMS authorized users view staff photos",
    "NMS staff upload own attendance photos",
    "NMS staff upload own documents",
    "NMS staff upload own profile photos",
  ]) {
    const start = draft.toLowerCase().indexOf('create policy "' + policy.toLowerCase() + '"');
    assert.notEqual(start, -1, "replacement must exist for " + policy);
    const end = draft.indexOf(";", start);
    const definition = draft.slice(start, end + 1);
    assert.match(definition, /<>\s*'super_admin'/i);
  }
});

test("aggregate RPC is bound to the active Super Admin hospital and authenticated caller", () => {
  assert.match(draft, /function public\.nms_super_admin_aggregate_summary\(/i);
  assert.match(draft, /security definer/i);
  assert.match(draft, /auth\.uid\(\)/i);
  assert.match(draft, /p\.role = 'super_admin'/i);
  assert.match(draft, /p\.is_active is true/i);
  assert.match(draft, /select p\.hospital_id\s+into v_hospital_id[\s\S]*?where p\.id = auth\.uid\(\)/i);
  assert.match(draft, /coalesce\(ns\.employment_status, 'active'\) = 'active'/i);
  assert.match(draft, /sa\.check_out_at <= now\(\)/i);
  assert.match(draft, /revoke all on function public\.nms_super_admin_aggregate_summary[\s\S]*?from public, anon, authenticated/i);
  assert.match(draft, /grant execute on function public\.nms_super_admin_aggregate_summary[\s\S]*?to authenticated/i);
});

test("draft remains outside production migrations and carries explicit validation gates", () => {
  assert.match(draft, /DESIGN DRAFT ONLY/i);
  assert.match(draft, /Required validation before this draft is promoted/i);
});

test("generic hospital-scoped read policies explicitly exclude Super Admin", () => {
  for (const policy of [
    "NMS read own hospital",
    "NMS read departments",
    "NMS read wards",
    "NMS read nursing beds",
    "NMS read nursing buildings",
    "NMS read nursing floors",
    "NMS read nursing rooms",
    "NMS read shifts",
    "NMS authenticated read document types",
    "NMS read own roster",
    "NMS read staff",
    "NMS staff read own attendance",
    "NMS staff read own documents",
    "NMS incharge ward assignments read",
    "Staff Nurse reads own patient assignments",
    "NMS staff view own documents",
    "NMS authorized users view attendance photos",
    "NMS authorized users view staff photos",
    "NMS staff upload own attendance photos",
    "NMS staff upload own documents",
    "NMS staff upload own profile photos",
  ]) {
    const start = draft.toLowerCase().indexOf('create policy "' + policy.toLowerCase() + '"');
    assert.notEqual(start, -1, "replacement must exist for " + policy);
    const end = draft.indexOf(";", start);
    assert.match(draft.slice(start, end + 1), /<>\s*'super_admin'/i, policy);
  }
  assert.match(validation, /generic hospital-scoped SELECT policies must explicitly exclude Super Admin/i);
  assert.match(validation, /expected 10 manager-helper policy paths/i);
  assert.match(validation, /expected 3 clinical-leader policy paths/i);
  assert.match(validation, /expected 10 operational-manager policy paths/i);
  assert.match(validation, /audit-log policy no longer uses the manager helper/i);
  assert.match(validation, /profile policy must retain own-profile access and manager access/i);
  assert.match(validation, /lost an approved nursing leadership role/i);
  assert.match(validation, /lacks an explicit Super Admin exclusion/i);
});

test("staging validation script checks helper, RPC grants, sensitive policies and RLS", () => {
  assert.match(validation, /pg_get_functiondef/i);
  assert.match(validation, /aggregate summary RPC must be STABLE/i);
  assert.match(validation, /aggregate summary RPC must return jsonb only/i);
  assert.match(validation, /aggregate summary RPC must pin an empty search_path/i);
  assert.ok(validation.includes("proconfig"));
  assert.ok(validation.includes('search_path=""'));
  assert.ok(validation.includes("provolatile"));
  assert.match(validation, /<> 's'/i);
  assert.match(validation, /has_function_privilege\('anon'/i);
  assert.match(validation, /has_function_privilege\('authenticated'/i);
  assert.match(validation, /aclexplode/i);
  assert.match(validation, /pg_policies/i);
  assert.match(validation, /directly grants Super Admin row or object access/i);
  assert.match(validation, /\[\^!<>\]/i);
  assert.match(validation, /nms_handover_can_access\(uuid, uuid, date\)/i);
  assert.match(validation, /handover access helper is not restricted to Staff Nurse/i);
  assert.match(validation, /relrowsecurity/i);
  assert.match(validation, /Manual authenticated JWT tests are still mandatory/i);
  assert.doesNotMatch(validation, /\b(create|alter|drop|grant|revoke|insert|update|delete)\s+(table|policy|function|role|schema|into|set|on|from)/i);
});



test("permissive policy audit covers profile and nursing handover records", () => {
  for (const table of [
    "profiles",
    "nursing_handovers",
    "nursing_handover_patients",
    "nursing_handover_ward",
    "nursing_handover_acknowledgements",
  ]) {
    assert.match(
      validation,
      new RegExp("'" + table + "'"),
      "staging policy audit must include " + table,
    );
  }
  assert.match(validation, /cmd in \('SELECT', 'ALL'\)/i);
  assert.match(validation, /permissive = 'PERMISSIVE'/i);
  assert.match(validation, /PostgreSQL combines permissive policies with OR/i);
  assert.match(validation, /Do not infer safety from a role\/helper substring/i);
  assert.match(validation, /lacks an explicit Super Admin exclusion/i);
  assert.doesNotMatch(validation, /not like '%nms_role\(\) = %'/i);
  assert.doesNotMatch(validation, /not like '%nms_is_manager\(\)%'/i);
});

test("department census includes every active department, including zero-patient departments", () => {
  assert.match(draft, /patient_total is the hospital's complete registered-patient count/i);
  assert.match(draft, /Department breakdown is the current admitted census/i);
  assert.match(draft, /left join public\.wards as w/i);
  assert.match(draft, /left join public\.admissions as a/i);
  assert.match(draft, /d\.is_active is true/i);
  assert.match(draft, /'department_patient_counts', v_department_patient_counts/i);
  assert.doesNotMatch(draft, /'department_total'/i);
});


test("aggregate reporting window rejects future start dates and oversized ranges", () => {
  assert.match(draft, /p_day_start > now\(\)/i);
  assert.match(draft, /p_day_end > p_day_start \+ interval '26 hours'/i);
  assert.match(draft, /Invalid reporting window/i);
});


test("Super Admin overview consumes the aggregate RPC department fields without removed totals", () => {
  assert.match(superAdminOverview, /summary\.department_patient_counts/);
  assert.match(superAdminOverview, /item\.department_name/);
  assert.match(superAdminOverview, /item\.patient_count/);
  assert.doesNotMatch(superAdminOverview, /summary\.department_total/);
  assert.match(superAdminOverview, /Department-wise Admitted Patient Census/);
  assert.match(superAdminOverview, /departments\.length/);
  assert.match(superAdminOverview, /Active departments:/);
});


test("staging validation requires all 21 replacement policies and SECURITY DEFINER RPC guards", () => {
  assert.match(validation, /expected 21 explicit Super Admin exclusion policies/i);
  assert.match(validation, /nms_attendance_check_in\(text, double precision/i);
  assert.match(validation, /nms_attendance_check_out\(double precision/i);
  assert.match(validation, /nms_get_my_primary_ward\(\)/i);
  assert.match(validation, /SECURITY DEFINER attendance\/ward RPC is not restricted to Staff Nurse/i);
  assert.match(validation, /aggregate RPC response does not match the approved seven-field contract/i);

  assert.match(validation, /position\('p_hospital_id' in lower\(v_aggregate_definition\)\) > 0/i);
  assert.doesNotMatch(validation, /lower\(v_aggregate_definition\) like '%p_hospital_id%'/i);
});

test("today-present uses a strict overlap boundary at local midnight", () => {
  assert.match(draft, /sa\.check_out_at > p_day_start and sa\.check_out_at <= now\(\)/i);
});


test("Super Admin dashboard renders only the six approved aggregate metrics", () => {
  for (const field of [
    "patient_total",
    "nursing_staff_total",
    "today_present",
    "currently_working",
    "pending_approval",
    "completed_shifts"
  ]) {
    assert.ok(superAdminOverview.includes("summary." + field), "missing aggregate field " + field);
  }
  const metricBlocks = [...superAdminOverview.matchAll(/const metrics = \[([\s\S]*?)\];/g)].map(match => match[1]);
  assert.equal(metricBlocks.length, 2, "dashboard and Hospital Overview must each render the approved metrics");
  for (const metricBlock of metricBlocks) {
    assert.equal((metricBlock.match(/^\s*\["/gm) || []).length, 6);
  }
  assert.match(superAdminOverview, /cards\.hidden = false/);
  assert.match(superAdminOverview, /Active departments:/);
  assert.doesNotMatch(superAdminOverview, /\.from\s*\(/);
  assert.doesNotMatch(superAdminOverview, /\.select\s*\(/);
  assert.match(superAdminAggregateRepository, /nms_super_admin_aggregate_summary/);
  assert.match(superAdminAggregateRepository, /p_day_start/);
  assert.match(superAdminAggregateRepository, /p_day_end/);
  assert.doesNotMatch(superAdminAggregateRepository, /p_hospital_id/);
});

test("Hospital Admin account management remains a same-hospital Super Admin exception", () => {
  assert.match(superAdminAdminFunction, /actor\.role !== "super_admin"/);
  assert.match(superAdminAdminFunction, /actor\.is_active !== true/);
  assert.match(superAdminAdminFunction, /\.eq\("role", "hospital_admin"\)/);
  assert.match(superAdminAdminFunction, /\.eq\("hospital_id", actor\.hospital_id\)/);
  assert.match(superAdminAdminFunction, /\.eq\("hospital_id", actor\.hospital_id\)[\s\S]*?maybeSingle\(\)/);
  assert.match(superAdminAdminFunction, /action === "list"/);
  assert.match(superAdminAdminFunction, /action === "create" \|\| action === "replace"/);
});


test("Super Admin navigation exposes only dashboard, assigned-hospital views and account management", () => {
  const start = roleMenuConfig.indexOf("super_admin: [");
  const end = roleMenuConfig.indexOf("  ],", start);
  assert.ok(start >= 0 && end > start);
  const menu = roleMenuConfig.slice(start, end);
  assert.match(menu, /Hospital Overview/);
  assert.match(menu, /User Account Management/);
  assert.doesNotMatch(menu, /Reports|Settings|Attendance|Patients|Nursing Staff|Duty Roster/);
  assert.doesNotMatch(superAdminOverview, /"reports", "settings"/);
});

test("Super Admin dashboard reuses one in-flight aggregate read across views", () => {
  assert.match(superAdminOverview, /let aggregateSummaryCache = null/);
  assert.match(superAdminOverview, /aggregateSummaryCache\?\.cacheKey === cacheKey/);
  assert.match(superAdminOverview, /aggregateSummaryCache = \{ cacheKey, promise \}/);
  assert.match(superAdminOverview, /aggregateSummaryCache = null/);
});


test("release gate documentation keeps production blocked until live security tests pass", () => {
  assert.match(releaseGateStatus, /Not approved for production merge or deployment/i);
  assert.match(releaseGateStatus, /Run #[0-9]+/);
  assert.ok(releaseGateStatus.includes("Live Super Admin aggregate-only security: **FAIL"));
  assert.ok(releaseGateStatus.includes("Two-hospital isolation: **NOT TESTED"));
  assert.ok(releaseGateStatus.includes("Merge/deploy: **BLOCKED"));
});

test("policy audit rejects common OR tautologies even when an exclusion substring exists", () => {
  assert.match(validation, /conservative tautology tripwire/i);
  assert.match(validation, /suspicious OR tautology/i);
  assert.match(validation, /true\|1\[/i);
  assert.match(validation, /<>\[/i);
  assert.match(validation, /authenticated staging tests/i);
});
