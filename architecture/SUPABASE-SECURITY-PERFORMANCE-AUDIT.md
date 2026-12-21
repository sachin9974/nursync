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
