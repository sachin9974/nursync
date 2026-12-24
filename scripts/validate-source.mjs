import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
const files = [];

function walk(directory) {
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) walk(path);
    else files.push(path);
  }
}

for (const directory of ["js", "css", "assets/js", "assets/css", "on-premise/web"]) walk(join(root, directory));
for (const name of readdirSync(root)) {
  const path = join(root, name);
  if (statSync(path).isFile() && extname(path) === ".html") files.push(path);
}
const uniqueFiles = [...new Set(files)];
const exists = path => {
  try { return statSync(path).isFile(); } catch { return false; }
};

// Enforce Clean Architecture: presentation/page modules must not call Supabase
// persistence, RPC, Storage, or Edge Functions directly. Auth bootstrap remains
// in the dedicated auth boundary; domain operations belong in application/data.
const persistenceBoundaryExceptions = [
  "js/data/",
  "js/supabase.js"
];
const persistenceCallPattern = /\bsupabase\s*\.\s*(?:from|rpc)\s*\(|\bsupabase\s*\.\s*functions\s*\.\s*invoke\s*\(|\bsupabase\s*\.\s*storage\s*\.\s*from\s*\(/;
for (const file of uniqueFiles.filter(path => path.endsWith(".js"))) {
  const relative = file.slice(root.length + 1).replaceAll("\\\\", "/");
  if (persistenceBoundaryExceptions.some(prefix => relative.startsWith(prefix))) continue;
  const source = readFileSync(file, "utf8");
  if (persistenceCallPattern.test(source)) {
    failures.push("Clean Architecture violation: direct Supabase persistence/invocation in presentation module " + relative + ". Move it behind an application use case and data repository.");
  }
}

let checkedImports = 0;
for (const file of uniqueFiles.filter(path => path.endsWith(".js"))) {
  const source = readFileSync(file, "utf8");
  const patterns = [
    /(?:import|export)\s+(?:[^"'\n]*?\s+from\s+)?["']([^"']+)["']/g,
    /import\(["']([^"']+)["']\)/g
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1];
      if (!specifier.startsWith(".")) continue;
      const relativePath = specifier.split(/[?#]/, 1)[0];
      const target = resolve(dirname(file), relativePath);
      checkedImports++;
      if (!exists(target)) failures.push("Missing JS import: " + file.slice(root.length + 1) + " -> " + specifier);
    }
  }
}

let checkedHtmlAssets = 0;
for (const file of uniqueFiles.filter(path => path.endsWith(".html"))) {
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(/(?:src|href)=["']([^"'#]+)["']/gi)) {
    const value = match[1].trim();
    if (!value || /^(?:[a-z]+:|\/\/)/i.test(value)) continue;
    const pathOnly = value.split(/[?#]/, 1)[0];
    if (!pathOnly) continue;
    checkedHtmlAssets++;
    if (!exists(resolve(dirname(file), pathOnly))) {
      failures.push("Missing local HTML asset/link: " + file.slice(root.length + 1) + " -> " + value);
    }
  }
}

const authUseCase = readFileSync(join(root, "js/application/use-cases/auth-workflows.js"), "utf8");
const menu = readFileSync(join(root, "js/components/role-menu-config.js"), "utf8");
const expectedRoles = ["super_admin","hospital_admin","hr_manager","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge","staff_nurse"];
const roleBlock = authUseCase.match(/APPROVED_NURSYNC_ROLES\s*=\s*Object\.freeze\(\[([\s\S]*?)\]\)/)?.[1] || "";
const allowedRoles = [...roleBlock.matchAll(/"([a-z_]+)"/g)].map(match => match[1])
  .filter(role => expectedRoles.includes(role));
const menuRoles = [...menu.matchAll(/^\s{2}([a-z_]+): \[/gm)].map(match => match[1]);
if (JSON.stringify([...new Set(allowedRoles)].sort()) !== JSON.stringify([...expectedRoles].sort())) {
  failures.push("Application authentication use case role allowlist does not match the eight approved NurSync roles.");
}
if (JSON.stringify([...new Set(menuRoles)].sort()) !== JSON.stringify([...expectedRoles].sort())) {
  failures.push("Role menu configuration does not define exactly the eight approved NurSync roles.");
}

const superAdminMenuBlockStart = menu.indexOf("  super_admin: [");
const superAdminMenuBlockEnd = menu.indexOf("\n  ],", superAdminMenuBlockStart);
const superAdminMenuBlock = superAdminMenuBlockStart >= 0 && superAdminMenuBlockEnd > superAdminMenuBlockStart ? menu.slice(superAdminMenuBlockStart, superAdminMenuBlockEnd) : "";
const superAdminMenuBlockLabels = [...superAdminMenuBlock.matchAll(/\["([^"]+)"/g)].map(match => match[1]);
if (JSON.stringify(superAdminMenuBlockLabels) !== JSON.stringify(["Dashboard", "Hospitals", "Hospital Overview", "User Account Management"])) {
  failures.push("Super Admin menu must stay limited to Dashboard, Hospitals, Hospital Overview and User Account Management.");
}
const superAdminOverview = readFileSync(join(root, "js/features/dashboard/super-admin-overview.js"), "utf8");
const superAdminRepositoryForValidation = readFileSync(join(root, "js/data/super-admin-aggregate-repository.js"), "utf8");
if (!superAdminRepositoryForValidation.includes('"nms_super_admin_aggregate_summary"') ||
    /supabase\s*\.\s*from\s*\(/.test(superAdminOverview) ||
    !superAdminOverview.includes("Total Patients") ||
    !superAdminOverview.includes("Today's Present") ||
    !superAdminOverview.includes("Currently Working") ||
    !superAdminOverview.includes("Pending Approval") ||
    !superAdminOverview.includes("Completed Shifts")) {
  failures.push("Super Admin dashboard must use the aggregate RPC and render only approved aggregate metrics.");
}
const superAdminAccountActions = readFileSync(join(root, "js/features/dashboard/account-form-actions.js"), "utf8");
if (!superAdminAccountActions.includes('"provision-hospital-role"') ||
    !superAdminAccountActions.includes('target_role: "hospital_admin"') ||
    !superAdminAccountActions.includes("verification_reference: verificationReference") ||
    /temporary_password|action:\s*"create"/.test(superAdminAccountActions)) {
  failures.push("Super Admin Hospital Admin creation must use the verified invitation workflow, never direct password creation.");
}

const nsMenuStart = menu.indexOf("  nursing_superintendent: [");
const nsMenuEnd = menu.indexOf("\n  ],", nsMenuStart);
const nsMenu = nsMenuStart >= 0 && nsMenuEnd > nsMenuStart ? menu.slice(nsMenuStart, nsMenuEnd) : "";
const nsMenuLabels = [...nsMenu.matchAll(/\["([^"]+)"/g)].map(match => match[1]);
if (JSON.stringify(nsMenuLabels) !== JSON.stringify([
  "Dashboard", "Nursing Staff", "Patients", "Departments & Wards",
  "Attendance", "Duty Roster", "Leave & Other Work", "Nursing Handover",
  "User Account Management", "Reports", "Profile / Settings"
])) {
  failures.push("Nursing Superintendent menu does not match the restored approved sidebar.");
}
const attendanceWorkflows = readFileSync(join(root, "js/application/use-cases/attendance-workflows.js"), "utf8");
if (!attendanceWorkflows.includes('"assistant_nursing_superintendent"') || /"nursing_supervisor"/.test(attendanceWorkflows)) {
  failures.push("Attendance manager roles must use Assistant Nursing Superintendent and exclude the retired Nursing Supervisor role.");
}

const hrMenuStart = menu.indexOf("  hr_manager: [");
const hrMenuEnd = menu.indexOf("\n  ],", hrMenuStart);
const hrMenu = hrMenuStart >= 0 && hrMenuEnd > hrMenuStart ? menu.slice(hrMenuStart, hrMenuEnd) : "";
for (const item of ["Create Employee", "Reserve Employee", "Document Verification", "Nursing Profile"]) {
  if (!hrMenu.includes('["' + item + '"')) failures.push("HR Manager menu is missing its required workspace: " + item);
}
if (/nursing_supervisor/.test(hrMenu)) failures.push("HR Manager menu must not expose the retired Nursing Supervisor role.");
const hrStaffRecords = readFileSync(join(root, "js/hr-nursing-staff-records.js"), "utf8");
if (!hrStaffRecords.includes('"assistant_nursing_superintendent"') ||
    /"nursing_supervisor"/.test(hrStaffRecords) ||
    /"hr_manager"/.test(hrStaffRecords.match(/const allowedRoles = \[([\s\S]*?)\];/)?.[1] || "")) {
  failures.push("Legacy Nursing Staff Records must allow Assistant Nursing Superintendent, exclude retired Nursing Supervisor, and stay separate from the HR-only Nursing Profile workspace.");
}
const hrReviewWorker = readFileSync(join(root, "supabase/functions/hr-review-staff-profile/index.ts"), "utf8");
if (!hrReviewWorker.includes('"nms_try_assign_permanent_employee_id"') ||
    !hrReviewWorker.includes("Compare-and-set the review state") ||
    !hrReviewWorker.includes("if (!updatedStaff)")) {
  failures.push("HR profile approval must atomically guard review state and assign the permanent Employee ID.");
}
const staffSubmitWorker = readFileSync(join(root, "supabase/functions/staff-submit-onboarding/index.ts"), "utf8");
if (!staffSubmitWorker.includes("onboarding_status.in.(id_assigned,profile_in_progress,correction_required)") ||
    !staffSubmitWorker.includes("if (!updatedStaff)")) {
  failures.push("Staff onboarding submission must not overwrite a profile already reviewed by HR.");
}
const hrLinkWorker = readFileSync(join(root, "supabase/functions/hr-link-reserved-employee-id/index.ts"), "utf8");
const hrLinkMigration = readFileSync(join(root, "supabase/migrations/20261222124000_atomic_reserved_employee_id_link.sql"), "utf8");
if (!hrLinkWorker.includes('"nms_link_reserved_employee_id"') ||
    !hrLinkMigration.includes("CREATE OR REPLACE FUNCTION public.nms_link_reserved_employee_id")) {
  failures.push("Reserved Employee ID linking must use the atomic hospital-scoped database function.");
}
const inchargeAssignmentModule = readFileSync(join(root, "js/features/dashboard/incharge-ward-assignment.js"), "utf8");
if (!inchargeAssignmentModule.includes("workspaceSection.appendChild(inchargeWardAssignmentPanel)") || /accountSection/.test(inchargeAssignmentModule)) {
  failures.push("Nursing Superintendent Ward Incharge assignments must be outside User Account Management.");
}
const invitationEmailWorker = readFileSync(join(root, "supabase/functions/send-invitation-email/index.ts"), "utf8");
if (!invitationEmailWorker.includes('case "assistant_nursing_superintendent"') ||
    /nursing_supervisor/.test(invitationEmailWorker)) {
  failures.push("Invitation email worker must support Assistant Nursing Superintendent and exclude retired Nursing Supervisor.");
}
const nsApprovalFunction = readFileSync(join(root, "supabase/functions/ha-review-supervisor-request/index.ts"), "utf8");
if (!nsApprovalFunction.includes('role: "assistant_nursing_superintendent"') ||
    /role: "nursing_supervisor"/.test(nsApprovalFunction)) {
  failures.push("Hospital Admin approval must issue Assistant Nursing Superintendent invitation payloads.");
}
const nsRetryFunction = readFileSync(join(root, "supabase/functions/ns-retry-invitation-email/index.ts"), "utf8");
if (!nsRetryFunction.includes("outbox_id: outbox.id")) {
  failures.push("Nursing Superintendent email retry must target the exact failed outbox item.");
}
if (/quality_manager/.test(authUseCase + menu)) failures.push("Removed role quality_manager reappears in auth/menu configuration.");

const superAdminStart = menu.indexOf("  super_admin: [");
const superAdminEnd = menu.indexOf("\n  ],", superAdminStart);
const superAdminMenu = superAdminStart >= 0 && superAdminEnd > superAdminStart
  ? menu.slice(superAdminStart, superAdminEnd)
  : "";
if (!superAdminMenu) {
  failures.push("Super Admin role menu definition is missing.");
} else if (/patients\.html|attendance\.html/.test(superAdminMenu)) {
  failures.push("Super Admin menu must not expose individual patient or attendance pages.");
}

const dashboardSource = readFileSync(join(root, "js/dashboard.js"), "utf8");
if (dashboardSource.split(/\r?\n/).some(line => line.startsWith("import ") && line.includes('from "./features/dashboard/'))) {
  failures.push("Dashboard role-specific feature modules must be loaded lazily after role verification.");
}
for (const modulePath of [
  "staff-nurse-overview.js",
  "hr-overview.js",
  "super-admin-overview.js",
  "nursing-superintendent-overview.js",
  "ns-role-invitation-manager.js",
  "ns-supervisor-request-form.js",
  "incharge-ward-assignment.js",
  "staff-profile-review.js",
  "ns-invitation-manager.js",
  "supervisor-request-review.js",
  "hospital-admin-accounts.js",
  "account-form-actions.js"
]) {
  if (!dashboardSource.includes('import("./features/dashboard/' + modulePath + '")') && !dashboardSource.includes('import("./features/dashboard/' + modulePath + '?')) {
    failures.push("Dashboard lazy-load contract is missing: " + modulePath);
  }
}

const superAdminModule = readFileSync(join(root, "js/features/dashboard/super-admin-overview.js"), "utf8");
const dashboardHtml = readFileSync(join(root, "dashboard.html"), "utf8");
if (!superAdminModule.includes('section.dashboard-cards[aria-label="Dashboard summary"]')) {
  failures.push("Super Admin dashboard must target the dedicated Dashboard Summary container.");
}
if (!dashboardHtml.includes('<section class="dashboard-cards" aria-label="Dashboard summary">')) {
  failures.push("Dedicated Dashboard Summary container is missing from dashboard.html.");
}
const superAdminRepository = readFileSync(join(root, "js/data/super-admin-aggregate-repository.js"), "utf8");
if (!superAdminRepository.includes('"nms_super_admin_aggregate_summary"')) {
  failures.push("Super Admin aggregate repository must call the approved aggregate-only RPC.");
}
if (!superAdminModule.includes("getSuperAdminAggregateSummary")) {
  failures.push("Super Admin dashboard must use the aggregate application use case.");
}
if (/\.from\(["'](?:patients|nursing_staff|staff_attendance|staff_documents|audit_logs|profiles)["']\)/.test(superAdminModule)) {
  failures.push("Super Admin dashboard must not query individual operational or identity tables directly.");
}

const securityDraftPath = join(root, "architecture/drafts/SUPER-ADMIN-AGGREGATE-ONLY-DRAFT.sql");
const securityDraft = readFileSync(securityDraftPath, "utf8");
const regressionMatrix = readFileSync(join(root, "architecture/ROLE-REGRESSION-MATRIX.md"), "utf8");
const managerDefinition = securityDraft.match(/create or replace function public\.nms_is_manager\(\)([\s\S]*?)\$function\$;/i)?.[1] || "";
const clinicalLeaderDefinition = securityDraft.match(/create or replace function public\.nms_is_clinical_leader\(\)([\s\S]*?)\$function\$;/i)?.[1] || "";
if (!managerDefinition || /super_admin/.test(managerDefinition)) {
  failures.push("Super Admin must be excluded from the manager RLS helper in the security draft.");
}
if (!clinicalLeaderDefinition || /super_admin/.test(clinicalLeaderDefinition)) {
  failures.push("Super Admin must be excluded from the clinical-leader RLS helper in the security draft.");
}
if (!securityDraft.includes("public.nms_super_admin_aggregate_summary(") ||
    !securityDraft.includes("p.id = auth.uid()") ||
    !securityDraft.includes("p.role = 'super_admin'") ||
    !securityDraft.includes("p.is_active is true")) {
  failures.push("Aggregate RPC must verify the active Super Admin from auth.uid().");
}
if (!securityDraft.includes("from public, anon, authenticated") ||
    !securityDraft.includes("to authenticated")) {
  failures.push("Aggregate RPC execute permissions must be explicitly restricted.");
}
for (const policy of [
  "NMS read own roster",
  "NMS read staff",
  "NMS staff read own attendance",
  "NMS read scoped nursing staff ward assignments",
  "NMS staff read own documents",
  "NMS staff upload own documents",
  "NMS incharge ward assignments read",
  "Staff Nurse reads own patient assignments",
  "NMS read own hospital",
  "NMS read departments",
  "NMS read wards",
  "NMS read nursing beds",
  "NMS read nursing buildings",
  "NMS read nursing floors",
  "NMS read nursing rooms",
  "NMS read shifts",
  "NMS HR view hospital documents",
  "NMS staff view own documents",
  "NMS authorized users view attendance photos",
  "NMS authorized users view staff photos",
  "NMS staff upload own attendance photos",
  "NMS staff upload own profile photos"
]) {
  if (!securityDraft.includes('drop policy if exists "' + policy + '"')) {
    failures.push("Super Admin RLS draft is missing an explicit policy review for: " + policy);
  }
}
if (!regressionMatrix.includes("storage.objects") ||
    !regressionMatrix.includes("nursing_incharge_ward_assignments")) {
  failures.push("Role regression matrix must cover Super Admin Storage and self-assignment access paths.");
}


// Shared navigation is a single application-wide contract. Every authenticated
// workspace page must load it from its entry module; page modules must not bind
// their own mobile menu handlers.
const navigationPages = [
  "attendance.html",
  "dashboard.html",
  "duty_roster.html",
  "hr-create-employee.html",
  "hr-document-verification.html",
  "hr-nursing-staff-records.html",
  "hr-reserved-employee-ids.html",
  "hr-staff-documents.html",
  "hr-staff-profile.html",
  "my-assigned-patients.html",
  "nursing-department.html",
  "nursing-handover.html",
  "nursing_profile.html",
  "nursing_staff.html",
  "patient-assignment.html",
  "patients.html",
  "staff-onboarding.html",
  "staff-ward-assignment.html"
];
for (const pageName of navigationPages) {
  const pagePath = join(root, pageName);
  if (!exists(pagePath)) {
    failures.push("Shared navigation page is missing: " + pageName);
    continue;
  }
  const pageHtml = readFileSync(pagePath, "utf8");
  if (!/class=["'][^"']*sidebar-toggle/.test(pageHtml) ||
      !/class=["'][^"']*sidebar-nav/.test(pageHtml) ||
      !/id=["']logout-button["']/.test(pageHtml)) {
    failures.push("Authenticated workspace shell must include Menu, navigation and Sign Out controls: " + pageName);
  }
  const pageScripts = [...pageHtml.matchAll(/<script\b[^>]*src=["']([^"']+)["'][^>]*>/gi)]
    .map(match => match[1].split(/[?#]/, 1)[0]);
  const entryScript = pageScripts.find(src => /^js\/(?!components\/)/.test(src));
  if (!entryScript) {
    failures.push("Authenticated workspace page has no JavaScript entry module: " + pageName);
    continue;
  }
  const entryPath = resolve(root, entryScript);
  if (!exists(entryPath)) {
    failures.push("Authenticated workspace page entry module is missing: " + pageName + " -> " + entryScript);
    continue;
  }
  const entrySource = readFileSync(entryPath, "utf8");
  if (!entrySource.includes("components/shared-navigation.js") ||
      !/setupSharedNavigation\s*\(\s*\)/.test(entrySource)) {
    failures.push("Page entry module must initialize the shared Menu and Sign Out controller: " + entryScript);
  }
}

const sharedNavigationPath = join(root, "js/components/shared-navigation.js");
const sharedNavigationSource = readFileSync(sharedNavigationPath, "utf8");
if (!sharedNavigationSource.includes('target.closest("#logout-button")') ||
    !sharedNavigationSource.includes('target.closest(".sidebar-toggle")') ||
    !sharedNavigationSource.includes('target.closest(".sidebar-nav a")') ||
    !sharedNavigationSource.includes('document.addEventListener("click"')) {
  failures.push("Shared navigation controller must own Menu toggle, page-link close and Sign Out handling.");
}
for (const file of uniqueFiles.filter(path => path.endsWith(".js") && path !== sharedNavigationPath)) {
  const source = readFileSync(file, "utf8");
  if (/\.sidebar-toggle|mobile-open/.test(source)) {
    failures.push("Duplicate page-level mobile Menu handler found outside shared-navigation.js: " + file.slice(root.length + 1));
  }
}
const roleMenuTargets = [...menu.matchAll(/\["[^"]+",\s*"([^"]+)"/g)]
  .map(match => match[1].split("#", 1)[0])
  .filter(Boolean);
for (const target of new Set(roleMenuTargets)) {
  if (!exists(join(root, target))) {
    failures.push("Role Menu points to a missing page: " + target);
  }
}

console.log("Checked " + checkedImports + " relative JS imports and " + checkedHtmlAssets + " local HTML assets/links.");
if (failures.length) {
  for (const failure of failures) console.error("::error::" + failure);
  process.exit(1);
}
console.log("NurSync static integrity checks passed.");
