# Supabase Security and Performance Audit

Audit date: 2026-12-21  
Project: `nms-hospital-management`  
Region: `ap-south-1`  
Database: PostgreSQL 17.12  
Scope: read-only review of database advisors, grants, function definitions, query plans, and the previous 24 hours of API logs, followed by two narrowly scoped privilege-hardening migrations.

## Changes applied

### 1. Internal ward lookup helper

`public.nms_is_active_staff_in_ward(uuid, uuid, uuid)` accepts a caller-supplied hospital ID. It is called by the SECURITY DEFINER patient-assignment RPC and its trigger guard; it is not referenced by an RLS policy or a browser-side RPC call.

Direct execution was revoked from `PUBLIC`, `anon`, and `authenticated`; `service_role` retains execution. The callers remain SECURITY DEFINER functions, so their internal call path is preserved.

Migration: `20261221155541_restrict_cross_hospital_staff_lookup_helper.sql`

### 2. Employee ID reservations

`public.staff_id_reservations` has RLS enabled and no client policies. The application accesses it through the authorized `hr-reserve-employee-id`, `hr-list-employee-reservations`, and `hr-link-reserved-employee-id` Edge Functions using the service role.

All table privileges were revoked from `PUBLIC`, `anon`, and `authenticated`. The service role retains SELECT, INSERT, UPDATE, and DELETE.

Migration: `20261221155610_restrict_staff_id_reservation_table_grants.sql`

Post-change verification confirmed no table grants for `anon` or `authenticated`; the service role retains its required grants.

### 3. Quality Manager role removal

The `profiles_role_check` constraint was updated to allow only the eight approved roles: Super Admin, Hospital Admin, HR Manager, Nursing Superintendent, Deputy Superintendent, Nursing Supervisor, Ward Incharge, and Staff Nurse. The profile table had no `quality_manager` accounts. The updated constraint and current role counts were verified after migration.

Migration: `20261221155702_remove_quality_manager_role.sql`

### 4. Staff photo storage lookup

The photo helper now selects its first storage bucket using the known path convention:
- Paths containing `/passport_photo/` try `staff-documents` first (current onboarding upload convention).
- Other/legacy profile-photo paths try `staff-photos` first.
- The alternate bucket remains as a compatibility fallback.

This avoids the known wrong-bucket-first request pattern while preserving older records. It is a frontend code change; it has not reached production because the branch is not deployed.

## Findings retained for careful follow-up

- Supabase advisor reports leaked-password protection disabled. This setting was not changed during this code/database review.
- 17 authenticated-callable SECURITY DEFINER warnings remain. The remaining functions include intentional application RPCs and RLS helpers; each needs role-specific review before any privilege change.
- 31 multiple-permissive-policy performance warnings remain. Policies are additive across nursing roles; do not merge or remove them without checking equivalent access semantics.
- 63 unindexed foreign-key warnings and 10 unused-index warnings remain. No indexes were added based solely on linter output.
- `notification_outbox` remains RLS-enabled with no client policy and is granted only to `service_role` (and the database owner).
- The app/auth role allowlists and the database role constraint now both exclude `quality_manager`; no such profile accounts existed.

## Performance evidence

The 24-hour API log sample showed variable database-origin response times. Most requests succeeded; the most variable reads included departments, wards, nursing staff, ward assignments, and attendance. The busiest reads were hospital-scoped. Query-plan inspection showed existing index use for attendance and ward assignments, and low estimated row counts for the small departments/wards tables. No index change was justified from this sample alone.

Profile images are lazy-loaded with IntersectionObserver in the Nursing Profile page. The storage helper fix above targets avoidable bucket lookup failures, not image compression. Actual post-fix production timings require deployment and a repeat log sample.

## Not yet verified

- Authenticated browser tests for every role and the HR Nursing Profile sign-out flow.
- Runtime verification of all Edge Function workflows with test accounts.
- Real-device page-load timing after the photo lookup change.
- Leaked-password protection setting change.
- Remaining SECURITY DEFINER and permissive-policy review.

No secret values were read or changed. No Edge Function code was deployed. No production frontend deployment was performed.


## Additional authorization finding — Super Admin data scope

A second pass inspected the live definitions of all 17 authenticated-callable SECURITY DEFINER functions and the RLS policies that invoke the role helpers. The functions all use an empty search_path, and the 17 warning-listed functions deny direct anon EXECUTE; their use by authenticated clients is not, by itself, proof of an exploit. Several are narrow boolean identity/ward-scope helpers or authenticated business RPCs with role and hospital checks.

However, the live RLS policy set does not fully match the approved Super Admin business rule (hospital-level aggregates only; no patient/staff record access or operational changes):

- nms_is_manager() includes super_admin, and is used by SELECT policies for nursing staff, profiles, attendance, audit logs, duty rosters, nursing staff ward assignments, and staff employment history.
- nms_is_clinical_leader() includes super_admin, and is used by admissions SELECT, INSERT, and UPDATE policies.
- An explicit NMS super admin read assigned hospital patients policy permits row-level patient SELECT.
- An explicit NMS HR read hospital documents policy includes super_admin for staff-document SELECT.

The branch dashboard currently requests a patient count with head: true, but that frontend choice does not constrain direct PostgREST access; RLS currently allows row-level reads. Therefore this is a confirmed authorization/business-rule mismatch, not just a UI issue.

### Safe remediation design (not applied)

1. Introduce a narrow aggregate-only RPC for Super Admin. It must derive the caller from auth.uid(), verify an active super_admin profile and its assigned hospital_id server-side, and return only approved aggregate values. It must not accept a caller-supplied hospital ID.
2. Change the Super Admin dashboard to use that RPC; do not query patient, nursing-staff, attendance, profile, document, or audit-log rows directly as Super Admin.
3. Remove Super Admin from broad nms_is_manager() and nms_is_clinical_leader() access paths only after checking every policy/function dependency. Add narrowly scoped explicit policies only for any metadata genuinely required by the dashboard.
4. Remove the explicit Super Admin patient-row and staff-document-row read policies once the aggregate RPC and UI are verified.
5. Test with two hospitals and all eight roles, including direct REST/RPC attempts (not only hidden UI controls), before deploying.

No change was made to these policies or functions during this audit. The fix is intentionally held because it changes live data visibility and requires authenticated cross-role regression testing. This finding should block production deployment of any branch change until resolved and verified.

### Function review notes

- All 17 warning-listed SECURITY DEFINER functions inspected are owned by postgres, have search_path set to empty, deny anon execution, and permit authenticated execution.
- nms_assign_patient_to_staff derives hospital scope from the caller profile, checks the caller's Ward Incharge role and assigned ward, verifies the active staff/ward match, and writes an audit snapshot.
- Attendance check-in derives the linked staff identity from auth.uid() and validates duty type, GPS bounds, photo path presence, and active staff linkage. Check-out derives the linked staff identity and updates only that staff member's open record; it does not repeat the active-employment check used at check-in. Whether terminated staff must be allowed to close an already-open shift is a policy decision; no change was made.
- Attendance review checks an operational-manager helper, restricts decisions to approved/rejected, and scopes updates to the caller's hospital and pending completed records.
- Staff-document review explicitly limits the caller to HR Manager or Hospital Admin and scopes the target document to the caller's hospital.
- Identity/ward helper functions return booleans or the caller's own primary ward and scope lookups to the authenticated user's hospital/ward assignments. Direct anon execution is denied on the warning-listed helpers.
- nms_is_operational_manager() is SECURITY INVOKER (not one of the 17 SECURITY DEFINER warnings); although its execute ACL includes anon, it calls the protected nms_role() helper and does not disclose role data to anonymous callers.
