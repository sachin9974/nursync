# NurSync Production Release Gate

Date: 2026-12-23
Project: nms-hospital-management
Branch: architecture/nursync-modular-foundation
Status: BLOCKED — safe branch checks may continue; production promotion is not authorized.

## What is verified

- Latest branch head verified by PR Run #703 and push Run #702: `3ade1fb06462ae279c962fd38ab79092be1af9e1`. Both workflows completed successfully after the release-status documentation update.

- Latest source-validation workflow passed on current branch head `3ade1fb06462ae279c962fd38ab79092be1af9e1` ([PR Run #703](https://github.com/sachin9974/nursync/actions/runs/51329823074); [push Run #702](https://github.com/sachin9974/nursync/actions/runs/51329811650)). Both completed all workflow steps successfully, including core tests, syntax, imports/assets/roles, import graph, handover role/tenant checks and page-weight budgets. The previous detailed run #657 recorded 315/315 core tests, 117 JavaScript files, 178 imports, 180 local assets/links and 117/117 reachable modules. The policy validator checks explicit Super Admin exclusions and trips on common OR tautologies, but is not a SQL parser and cannot prove live policy semantics.
- This is branch/static validation only; it does not prove live RLS, signed-JWT REST/Storage behavior, staging migration execution, or browser runtime behavior.
- The current production project is ACTIVE_HEALTHY.
- The live profile inventory currently contains one active profile each for: hospital_admin, hr_manager, nursing_superintendent, staff_nurse, super_admin, and ward_incharge.
- The live hospital table currently contains one hospital record.
- No active deputy_superintendent or nursing_supervisor profile was found in the previous role inventory; quality_manager was intentionally removed from the role model by migration.
- The database SQL connector reports db_role=postgres with auth.uid(), nms_role(), and nms_hospital_id() all NULL. This is not an authenticated user session and cannot prove RLS behavior.

## Candidate work that remains branch-only

- Super Admin aggregate-only dashboard and RPC draft.
- Super Admin manager/clinical-leader helper and policy exclusions.
- Staff Nurse-only attendance check-in/check-out and primary-ward RPC guards.
- Validation SQL and static regression tests.

Do not apply these candidates to production until all gates below pass.

## Required release gates

### A. Static and migration checks
- [ ] Rebase/compare branch against the current default branch; confirm no unexpected conflicts.
- [ ] Run the complete source-validation workflow on the exact candidate commit.
- [ ] Apply every candidate migration to an isolated test database, not production.
- [ ] Run the candidate SQL validation script after migrations.
- [ ] Re-run the complete inventory of public SECURITY DEFINER functions, grants, public RLS policies, and storage.objects policies.
- [ ] Verify no Super Admin direct operational-row path remains, including self-row, helper, explicit, Storage, and SECURITY DEFINER RPC paths.
- [ ] Verify all intended non-Super-Admin policy paths remain unchanged.

### B. Authenticated role matrix
Use real JWT-authenticated API/browser sessions. Never treat postgres/service-role SQL output or SET ROLE simulation as a user test.

- [ ] Super Admin: aggregate summary works only for assigned hospital; direct patient, admission, staff, profile, attendance, roster, document, audit-log, assignment, and Storage reads are denied or empty; operational writes and approval actions are denied.
- [ ] Hospital Admin: approved hospital-scoped admin workflows continue to work.
- [ ] HR Manager: employee onboarding, reservation, document verification, nursing profile, and authorized attendance review continue to work.
- [ ] Nursing Superintendent: authorized patient/ward/handover and role-request workflows continue to work.
- [ ] Deputy Superintendent: assigned nursing leadership scope works.
- [ ] Nursing Supervisor: approved request/invitation and assigned nursing scope works.
- [ ] Ward Incharge: own-ward roster, staff, patients, and handover-related scope works.
- [ ] Staff Nurse: own profile/attendance, assigned patients, and handover acknowledgement work; unassigned patient access fails.

### C. Tenant isolation
- [ ] Test with two distinct hospitals and real users from each.
- [ ] For every role, attempt direct REST SELECT and mutation against the other hospital's records.
- [ ] Verify RPCs and Edge Functions derive hospital scope from the authenticated actor, not caller-supplied hospital IDs.
- [ ] Verify signed Storage URL behavior and object policy isolation; account for already-issued signed URLs.
- [ ] Verify logout/session switching does not leak cached data across users or hospitals.

### D. Release and rollback
- [ ] Product-owner review of role behavior and aggregate metrics.
- [ ] Confirm migration order and rollback/forward-fix plan.
- [ ] Confirm backup/recovery readiness before any production DDL.
- [ ] Merge only after all gates pass.
- [ ] Deploy frontend and production migrations in a controlled sequence.
- [ ] Re-run post-deploy authenticated smoke tests and inspect Supabase/GitHub logs.

## Current decision

Production is not aggregate-only yet. The release is blocked because authenticated multi-role tests and two-hospital isolation have not been demonstrated. Do not merge, deploy, apply candidate migrations, modify production policies/functions, create a paid Supabase branch/project, or create test users in production as a substitute for an isolated environment.

## Lowest-friction next validation path

Use an already available isolated test Supabase project if one exists. If none exists, first decide on an approved no-cost test environment. Do not create a Supabase branch/project that may incur charges without explicit cost approval. Obtain test sessions through the app's normal login flow; do not paste passwords, service-role keys, or JWTs into chat.
