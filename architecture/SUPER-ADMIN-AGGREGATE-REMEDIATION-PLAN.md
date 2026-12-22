# Super Admin Aggregate-Only Remediation Plan

Date: 2026-12-21
Project: `nms-hospital-management`
Status: Design only — no production policy/function changes applied.

## Required product rule

Super Admin is limited to read-only, assigned-hospital aggregate counts. It must not read individual patient, staff, attendance, document, audit-log, employment-history, roster, admission, ward-assignment, or other operational rows. It must not create, update, approve, reject, or delete operational records.

The aggregate endpoint must derive identity and hospital scope from the authenticated session. It must not accept a caller-provided hospital ID or arbitrary filters that can widen scope.

## Confirmed live RLS paths

The following live policies currently expose rows through `nms_is_manager()`, which includes `super_admin`:

| Table | Policy | Operation | Effect |
|---|---|---|---|
| audit_logs | NMS read audit logs | SELECT | Reads hospital audit rows |
| duty_rosters | NMS read own roster | SELECT | Manager branch reads hospital roster rows |
| nursing_staff | NMS read staff | SELECT | Manager branch reads hospital staff rows |
| nursing_staff_ward_assignments | NMS read scoped nursing staff ward assignments | SELECT | Manager branch reads hospital assignment rows |
| profiles | NMS read permitted profiles | SELECT | Manager branch reads hospital profiles |
| staff_attendance | NMS managers read hospital attendance | SELECT | Reads hospital attendance rows |
| staff_employment_history | NMS read staff employment history | SELECT | Reads hospital employment history |

The following live policies currently include `super_admin` through `nms_is_clinical_leader()`, which includes the same five roles:

| Table | Policy | Operation |
|---|---|---|
| admissions | NMS clinical admission read | SELECT |
| admissions | NMS clinical admission insert | INSERT |
| admissions | NMS clinical admission update | UPDATE |

Additional explicit Super Admin policies:

| Table | Policy | Operation |
|---|---|---|
| patients | NMS super admin read assigned hospital patients | SELECT |
| staff_documents | NMS HR read hospital documents | SELECT |

These findings were confirmed from live `pg_policies` and live function definitions on 2026-12-21.

A second read-only pass found additional direct-read paths that must also be closed for the aggregate-only rule:

- Self-record paths can expose a Super Admin's own nursing_staff, staff_attendance, staff_documents, duty_rosters, nursing_staff_ward_assignments, nursing_incharge_ward_assignments, or nursing_patient_assignments if an account is also linked to a staff/assignment row.
- Broad hospital-scoped SELECT policies expose hospital metadata and structure rows in hospitals, departments, wards, nursing_beds, nursing_buildings, nursing_floors, nursing_rooms, and shifts.
- The active document-type reference table is also directly readable.
- Storage policies independently expose staff-documents to Super Admin and can expose own staff documents/photos/attendance photos through linked staff records. Database-table RLS alone does not close Storage access.

The design draft now includes explicit Super Admin exclusions for these self-record, structure, reference-data, and Storage paths. These draft changes have not been applied to production and still require staging validation. The three relevant Storage buckets (staff-documents, staff-photos, attendance-photos) are currently private; the remaining risk is their row-level object policies and any previously issued signed URLs.

## Full policy-surface cross-check (2026-12-21)

A further read-only scan covered all public-schema policies whose predicates reference the authenticated hospital, the current user, the manager/clinical-leader helpers, or the Super Admin role, plus every policy on `storage.objects`.

- The complete public policy scan found no additional broad Super Admin path beyond the manager-helper, clinical-leader-helper, explicit patient/document, self-record, and hospital/structure/reference paths listed above.
- Nursing handover tables were included in the scan. Their ordinary read policies call `nms_handover_can_access(...)`, whose live definition explicitly requires `nms_role() = 'staff_nurse'`; the separate Nursing Superintendent and nursing-leader policies explicitly name only their intended nursing roles. These paths do not grant Super Admin access. Preserve these role boundaries; do not add Super Admin to any handover policy.
- `nursing_role_requests` read access is explicitly Hospital Admin only. `user_invitations` read access is explicitly Hospital Admin only.
- Storage object policies were fully enumerated. The Super Admin exposures are the HR hospital-documents policy and the manager-helper branch of staff-photo / attendance-photo read policies. Own-record branches for staff documents, staff photos, and attendance photos also need explicit Super Admin exclusion because an account could be linked to a staff row. HR staff-photo viewing is already HR Manager only. Upload policies use HR Manager or the manager helper; removing Super Admin from the manager helper closes the latter path. The draft's policy replacements must preserve all existing HR and staff-own paths for non-Super-Admin roles.
- The live manager and clinical-leader helpers are SQL, STABLE, SECURITY DEFINER functions owned by `postgres`, with an empty search path. Their live definitions include Super Admin plus Hospital Admin, Nursing Superintendent, Deputy Superintendent, and Nursing Supervisor. The draft replacement keeps the latter four roles and excludes only Super Admin. `nms_is_operational_manager()` already excludes Super Admin and remains unchanged.
- The live active-profile helpers `nms_role()` and `nms_hospital_id()` derive the active role and hospital from `profiles` using `auth.uid()`; the aggregate RPC independently verifies the exact Super Admin role and active profile before deriving its hospital scope.

This is a policy-definition review, not a successful authenticated API penetration test. It cannot prove behavior for every JWT, signed URL, role, or cross-hospital account. Those release tests remain mandatory.

## Additional SECURITY DEFINER RPC review (2026-12-22)

A read-only live inventory of public SECURITY DEFINER functions executable by authenticated found 19 functions. Two attendance write RPCs were a separate Super Admin bypass path:

- nms_attendance_check_in(...) created an attendance row after confirming an authenticated user had exactly one active linked nursing_staff record, but did not verify the profile role.
- nms_attendance_check_out(...) updated an open attendance row using the linked staff record, but likewise did not verify the profile role.
- nms_get_my_primary_ward() returned a linked Staff Nurse's ward ID/name without checking the profile role; the UI caller is the Staff Nurse dashboard.

Both functions are SECURITY DEFINER, so table RLS alone cannot enforce the product rule for these calls. A candidate branch migration, 20261222073000_restrict_attendance_rpc_to_staff_nurse.sql, adds an explicit nms_role() IS DISTINCT FROM 'staff_nurse' rejection before attendance staff lookups/writes, and makes nms_get_my_primary_ward() return no rows unless the caller is Staff Nurse. EXECUTE remains limited to authenticated. A static regression test checks the guards, order, SECURITY DEFINER/search_path settings, and grants.

This candidate migration is branch-only and has not been applied to the live project. It must be tested with Staff Nurse, Super Admin (including a Super Admin account linked to a staff row), all other six roles, and cross-hospital accounts before deployment. The same authenticated SECURITY DEFINER inventory must be re-run after the full remediation to catch any remaining write/read RPC paths that bypass RLS.

## Existing non-Super-Admin policies to preserve

- `nursing_staff`: the self-row condition in NMS read staff must remain for non-Super-Admin linked staff only.
- `profiles`: the `id = auth.uid()` self-profile condition must remain.
- `duty_rosters`: the own-roster EXISTS condition must remain for Staff Nurse and other intended non-Super-Admin staff.
- `nursing_staff_ward_assignments`: `nms_can_read_staff_ward_assignment(...)` must remain for its authorized scoped role behavior.
- `admissions`: separate Staff Nurse assigned-admission and Ward Incharge active-ward admission policies must remain unchanged.
- `patients`: separate Hospital Admin, Nursing Superintendent, Staff Nurse assigned-patient, and Ward Incharge own-ward policies must remain unchanged.
- `staff_documents`: HR Manager/Hospital Admin review access and staff-own-document access must remain unchanged for non-Super-Admin roles.
- Self-record access paths for attendance, assignments, and own documents must continue working for the appropriate nursing roles, but must explicitly exclude Super Admin.
- Hospital metadata, departments, wards, rooms, beds, floors, buildings, shifts, and document-type reads must remain available to existing non-Super-Admin roles.
- Storage own-photo/document paths and HR document review access must remain available to intended non-Super-Admin roles.
- Nursing handover access remains role-specific (Staff Nurse / NS / nursing leaders) and must not be broadened to Super Admin.
- `nms_is_operational_manager()` already excludes Super Admin and should remain the gate for operational writes.

Do not drop or replace an entire table's policy set to remove Super Admin access. RLS policies are additive.

## Safe implementation sequence

1. **Schema and metric verification (read-only):** inspect exact columns, foreign keys, hospital scoping, and count definitions for patients, nursing staff, attendance, pending approvals, completed shifts, and departments. Confirm whether department-wise patient counts are representable. `patients` has no `department_id`, but `admissions` has `ward_id` and `wards` has `department_id`, so current/admitted patient counts by department may be derived through a hospital-scoped admissions → wards join. Historical patients without a linked admission cannot be assigned to a department without a defined rule.
2. **Aggregate RPC:** add a narrowly scoped SECURITY DEFINER function. It must:
   - require `auth.uid()`;
   - load the caller's active profile from `public.profiles`;
   - require role exactly `super_admin`;
   - derive one assigned `hospital_id` from that profile;
   - return only explicitly approved numeric aggregate fields; no hospital contact details or individual-level metadata;
   - never return row identifiers, names, patient details, staff identifiers, attendance rows, or document metadata;
   - reject missing/inactive/unassigned profiles;
   - use an empty `search_path`, schema-qualified references, and a strict EXECUTE ACL (revoke PUBLIC/anon; grant authenticated).
3. **Dashboard migration:** replace all direct Super Admin queries in `js/features/dashboard/super-admin-overview.js` with the aggregate RPC. Remove row-based attendance processing. Do not rely on `head: true` as a security boundary.
4. **RLS tightening:** after the RPC is ready and tested, redefine `nms_is_manager()` and `nms_is_clinical_leader()` without `super_admin`. Preserve their existing permissions for Hospital Admin, Nursing Superintendent, Deputy Superintendent, and Nursing Supervisor. Remove the explicit patient and staff-document Super Admin SELECT policies. Add explicit Super Admin exclusions to self-record policies, hospital/structure/reference SELECT policies, and relevant Storage object policies. Re-check every public and storage SELECT/ALL policy after migration.
5. **Negative direct API tests:** authenticate as Super Admin and directly attempt SELECT against every prohibited table plus INSERT/UPDATE/DELETE against operational tables. All must fail or return no rows. The aggregate RPC must return only numeric aggregate fields for the caller's assigned hospital. Attempts to pass another hospital ID must be impossible because no hospital parameter exists.
6. **Role regression:** test all eight roles and two distinct hospitals. Prove that the seven non-Super-Admin roles retain their previous authorized access and that no cross-hospital reads/writes are possible.
7. **Release gate:** CI green, authenticated browser tests, direct REST/RPC negative tests, two-hospital isolation, logout checks, and product-owner review. Only then consider merge/deploy.

## Separate Hospital Admin account workflow

The Super Admin's Hospital Admin account management remains a separately approved exception to the aggregate-only operational dashboard. The existing super-admin-manage-hospital-admin Edge Function verifies an active Super Admin, derives hospital scope from the actor's profile, and restricts target accounts to Hospital Admin profiles in that same hospital. The dashboard does not need direct profiles or hospitals table access for this workflow. Regression tests must verify the function's list/create/update-email/reset-password/deactivate actions remain scoped and unavailable to other roles.

## Dashboard presentation rule

- The main Dashboard Summary contains the six approved operational counts: patient records, nursing staff, today's present, currently working, pending attendance approvals, and completed shifts. Today's present counts staff with attendance overlapping the local day; completed shifts are attributed to their checkout day. Both definitions include overnight nursing shifts.
- Hospital Overview shows the department total as plain text and department-wise currently admitted patient counts; it must not repeat the same metric cards.
- The Super Admin sidebar must not link to individual Patients or Attendance pages.
- The browser must call only the aggregate RPC for these counts and must not query operational tables directly.

## Known caution

A function helper's removal affects every policy that invokes it. The manager helper is currently used by seven SELECT policies; the clinical-leader helper is used by three admissions policies. The explicit patient and document policies are separate paths and must also be addressed. A dashboard-only fix is insufficient.

## Current release state

- This plan is documentation only.
- No Super Admin RLS/function change has been applied to production.
- No branch merge or production deployment has occurred.
- Authenticated multi-role browser/API tests are not yet available, so the production release remains blocked.

## Consolidated implementation review (2026-12-22)

The branch-only implementation and source checks now cover the following:

- The aggregate RPC accepts only local-day start/end bounds; it derives the active Super Admin's hospital from `auth.uid()` and returns only seven approved fields: patient total, active nursing staff total, today's present, currently working, pending approval, completed shifts, and department-wise admitted patient counts.
- Department census is derived through hospital-scoped admissions → wards → departments joins. Every active department is returned, including departments with zero admitted patients. The dashboard derives the active department total from the returned array rather than requiring a separate RPC field.
- Today's present uses a strict overlap boundary at local midnight and includes overnight attendance. Completed shifts are attributed to the checkout day. India-local date bounds are covered by an Asia/Kolkata regression test.
- The Super Admin dashboard uses the aggregate repository only; it does not query operational tables directly. It renders exactly six approved summary cards. Hospital Overview displays the department count as plain text and the department census without duplicate cards.
- Super Admin navigation is restricted to Dashboard, assigned-hospital views, and User Account Management. Reports, Settings, Attendance, Patients, Duty Roster, and staff pages are not in the Super Admin menu.
- The separately approved Hospital Admin account-management exception remains available only to an active Super Admin and is scoped by the actor's assigned hospital in the trusted Edge Function.
- The candidate attendance hardening migration requires the Staff Nurse role for attendance check-in/check-out and primary-ward lookup. The staging validation script now checks these SECURITY DEFINER paths, the seven-field aggregate contract, and the existence of all 21 explicit Super Admin exclusion policies.
- Source regression tests cover these boundaries. GitHub Actions run #486 on commit `68c87b2958c3d9d15d23166a6f2a31574bf0b180` passed: JavaScript syntax, all 268 core tests, source/import/role validation, import-graph audit, Nursing Handover role/tenant checks, and page-weight audit.

### Production state remains unchanged

A read-only check of the live Supabase project after this branch work confirmed:

- `nms_super_admin_aggregate_summary` does not exist in the live database.
- Live `nms_is_manager()` and `nms_is_clinical_leader()` still include `super_admin`.
- The direct Super Admin patient policy and the Super Admin branches in staff-document and Storage-document read policies still exist.

Therefore the production database is **not yet aggregate-only**. The branch contains candidate code and passing source CI, not a production security fix. No migration was applied, no branch merge was made, and no live deployment occurred. Do not promote this work until a staging environment is available and the authenticated eight-role / two-hospital API, RLS, Storage, and cross-hospital regression matrix passes. Source CI does not replace those tests.



## Live production re-audit (2026-12-22, read-only)

A fresh live Supabase inspection was run after the branch implementation review. It made no database writes.

- The live migration history currently ends at `20261222013946_ns_own_supervisor_request_history`. Neither the aggregate-only candidate nor `20261222073000_restrict_attendance_rpc_to_staff_nurse` is present in production migration history.
- `public.nms_super_admin_aggregate_summary(timestamptz, timestamptz)` is still absent.
- Live `nms_is_manager()` and `nms_is_clinical_leader()` still include `super_admin`; `nms_is_operational_manager()` excludes it.
- Live admissions SELECT/INSERT/UPDATE policies all call `nms_is_clinical_leader()`; the live audit-log, staff, roster, staff-ward-assignment, attendance, employment-history, and profile policies call `nms_is_manager()`.
- The explicit patient SELECT policy for Super Admin remains. The live HR document SELECT policy still names Super Admin.
- Storage still has a Super Admin path through the HR staff-documents read policy and manager-helper branches in staff-photo / attendance-photo reads. Own-record Storage policies also need the explicit exclusion in the candidate draft.
- Live attendance check-in/check-out SECURITY DEFINER definitions still lack the Staff Nurse role guard. The candidate migration remains unapplied.
- The three private Storage buckets remain `staff-documents`, `staff-photos`, and `attendance-photos`. Private buckets do not remove object-policy access or revoke already issued signed URLs.
- Read-only migration inventory, function definitions, table policies, and Storage object policies were inspected. No authenticated eight-role/two-hospital JWT matrix was run.

**Release decision:** no production DDL, policy, function, Edge Function, secret, or data changes were made. The production release remains blocked. The candidate draft should not be promoted as-is until a staging environment can validate compilation, the 21 policy exclusions, all existing non-Super-Admin workflows, authenticated direct API denial, Storage/signed-URL behavior, and two-hospital isolation. Do not create a billable staging project or Supabase branch without the user's explicit cost approval.
