# NurSync Release Gate Status — 2026-12-23

## Decision

**Not approved for production merge or deployment.** The branch work is CI-green, but the live Super Admin aggregate-only security requirement is not yet met. No production migration, policy, function, account, or deployment was changed during this review.

## Confirmed branch state

- Repository: `sachin9974/nursync`
- Working branch: `architecture/nursync-modular-foundation`
- Compared with `main`: the working branch is ahead, with no behind commits observed in the comparison.
- Latest completed source-validation workflow on the current security-code head `9b1df9f0a0ee719d4ef54237d698087a0d61f5c1`: [PR Run #687](https://github.com/sachin9974/nursync/actions/runs/51324391331) and matching [push Run #686](https://github.com/sachin9974/nursync/actions/runs/51324384615) both **PASS**. The suite passed 320/320 core tests and 15/15 Handover role/tenant checks. JavaScript syntax, local imports/assets/roles, import graph, handover boundaries, and page-weight checks all passed. The source audit covered 117 JavaScript files, 178 relative imports, 180 local HTML assets/links, 117/117 reachable modules, zero orphans, and zero import cycles. Handover initial JS+CSS assets total 188,353 bytes (86% of the configured combined budget).
- The Handover RPC guard requires exactly one active linked Staff Nurse row; duplicate patient acknowledgements are rejected and completion counts distinct patient acknowledgements.
- The Super Admin policy validator rejects common unconditional-true OR patterns. This is a conservative text tripwire, not a SQL parser or proof of expression safety.
- Candidate SQL has not been executed against staging. Browser runtime profiling and authenticated browser/API tests remain outstanding.
- The aggregate RPC staging validator asserts SECURITY DEFINER, STABLE volatility, jsonb return type, and an empty search_path. The atomic handover acknowledgement candidate rejects duplicate patient acknowledgements and counts distinct patient rows to prevent duplicate acknowledgements from falsely completing a handover.
- The same run confirms source/static checks only; candidate SQL has not been executed against staging. Browser runtime profiling and authenticated browser/API tests are still outstanding.
- The current branch contains the aggregate-only SQL design draft, its schema validation script, and the Staff Nurse-only attendance RPC candidate migration. Candidate migration `20261223120000_restrict_supervisor_request_rpc_to_service_role.sql` revokes `nms_create_supervisor_request` execution from PUBLIC/anon/authenticated and grants it only to `service_role`, with a regression test for the grant boundary and verified Edge Function call path. Candidate migration `20261223123000_harden_attendance_and_document_review_rpc_grants.sql` revokes PUBLIC/anon execution on `nms_attendance_review` and `nms_review_staff_document`, then grants authenticated execution; both functions retain their in-function role and hospital checks. Regression tests cover these grants. Effective live database privileges still require catalog verification. None of these candidate migrations are production-applied.

## Live database findings

The production database still has no `nms_super_admin_aggregate_summary(timestamptz, timestamptz)` function.

The live definitions of `nms_is_manager()` and `nms_is_clinical_leader()` still include `super_admin`. The live patient SELECT policy explicitly permits Super Admin reads, the HR staff-document SELECT policy includes Super Admin, and Storage policies retain Super Admin access through the hospital-document and manager-helper branches. Own-record Storage paths also need the explicit exclusion in the design draft.

The live attendance SECURITY DEFINER functions `nms_attendance_check_in` and `nms_attendance_check_out` still lack the Staff Nurse role guard. The matching candidate migration remains branch-only.

## Read-only authenticated-role RLS simulation

A database-side simulation was run sequentially for the six active profile roles using `SET ROLE authenticated` plus per-user `request.jwt.claim.sub` values. Each role's RLS queries were executed after the claim was set, in separate statements inside one read-only PL/pgSQL block. The test confirmed that `auth.uid()`, `nms_role()`, and the active role helpers resolved as expected, and RLS was active on the audited tables.

Observed results:

- **Super Admin:** direct row visibility remained broad across patients, admissions, nursing staff, attendance, documents, audit logs, rosters, staff-ward assignments, profiles, and the three private Storage buckets. The manager and clinical-leader helpers both returned true. This is a confirmed failure of the aggregate-only product rule.
- **Hospital Admin and Nursing Superintendent:** manager/clinical-leader helper access remained enabled, as intended for their operational workflows.
- **HR Manager:** manager/clinical-leader helpers were false; HR-specific staff, attendance, document and Storage access paths remained available.
- **Staff Nurse:** helper access was false; patient/admission visibility was scoped through assigned-patient policies, with own staff/profile/attendance paths.
- **Ward Incharge:** helper access was false; ward-scoped policy paths remained distinct.

**Important limitation:** this is a PostgreSQL RLS simulation using the current active profile identities, not a signed user JWT through PostgREST/Storage HTTP APIs. It is useful evidence of the live policy behavior but does not replace authenticated browser/API tests or signed-URL checks. No row contents, patient identifiers, staff identifiers, or document contents were read for this matrix; only counts and role/helper results were observed.

## Tenant and role coverage blockers

- The live profile inventory currently contains one hospital only. A real second-hospital account/data set is not available, so cross-hospital isolation cannot be demonstrated against two tenants.
- Active test profiles exist for Hospital Admin, HR Manager, Nursing Superintendent, Staff Nurse, Super Admin, and Ward Incharge.
- Active Deputy Superintendent and Nursing Supervisor test profiles are not present. Their role-preservation tests remain outstanding.

## Required before production release

1. Apply the complete candidate remediation to an isolated staging database only after an approved test environment is available.
2. Validate the aggregate RPC returns only the seven approved aggregate fields and derives hospital scope from the authenticated Super Admin profile.
3. Run signed-JWT direct REST and Storage API tests for Super Admin, including a Super Admin account linked to a nursing-staff row. Prohibited direct reads and operational writes must be denied; only the aggregate RPC and separately approved Hospital Admin account-management exception may remain.
4. Run the same regression suite for Hospital Admin, HR Manager, Nursing Superintendent, Deputy Superintendent, Nursing Supervisor, Ward Incharge, and Staff Nurse.
5. Prove cross-hospital isolation using two distinct hospital tenants and accounts.
6. Check Storage object policies and previously issued signed URL behavior/expiry separately.
7. Re-run the SECURITY DEFINER inventory, schema validation, full CI, and authenticated browser smoke tests.
8. Obtain product-owner review before merge/deploy.

## Current release status

- Branch CI: **PASS on HEAD `9b1df9f0...` (PR Run #687 / push Run #686); 320/320 core tests; 15/15 Handover role/tenant checks; all workflow steps passed.**
- Live Super Admin aggregate-only security: **FAIL — direct operational reads remain**
- Live attendance RPC Staff Nurse guard: **NOT APPLIED**
- Two-hospital isolation: **NOT TESTED — only one live hospital**
- Signed-JWT REST/Storage validation: **PENDING**
- Production changes made in this review: **NONE**
- Merge/deploy: **BLOCKED**
