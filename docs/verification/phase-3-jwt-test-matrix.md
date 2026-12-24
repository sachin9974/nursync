# Phase 3 Authenticated JWT and Two-Hospital Test Matrix

Status: **NOT RUN** — requires an isolated Supabase test database with two synthetic hospitals and eight synthetic user identities. Do not create test identities or seed rows in the production project.

## Fixture design

Create only in a disposable test environment:

- Hospital A and Hospital B with distinct UUIDs.
- One active user/profile per approved database role in Hospital A.
- One matching role user in Hospital B for cross-tenant denial checks.
- One synthetic patient and active admission in each hospital.
- One nursing staff profile, ward assignment, roster, attendance record, staff document and handover record in each hospital.
- A second Auth invitation token for replay/expiry tests.

Use synthetic names and documents only. Never copy production patient/staff data into fixtures.

## Role-by-role allow/deny matrix

| Database role | Expected allow | Expected deny |
|---|---|---|
| super_admin | Assigned-hospital aggregate RPC only | Patient/staff row reads, Storage object reads, all mutations, tenant administration |
| hospital_admin | Own-hospital patient directory, admission/transfer/discharge, hospital nursing structure, supervisor request review | Other-hospital rows; HR document approval unless explicitly delegated |
| hr_manager | Own-hospital staff onboarding, employee ID reservation, document review, nursing profiles, attendance read-only | Patient/admission reads and writes; roster and clinical handover writes |
| nursing_superintendent | Own-hospital nursing leadership, ward-incharge assignment, separate Ward Incharge/Staff Nurse attendance views, handover oversight | Patient admission and HR document approval |
| deputy_superintendent | Only delegated nursing scope | Unassigned ward/hospital scope, patient admission, HR document approval |
| assistant_nursing_superintendent | Approved Nursing Supervisor workflow scope and delegated attendance/ward oversight | Hospital administration, HR approval, patient admission |
| ward_incharge | Assigned ward roster, assigned-ward staff, ward attendance, assigned patient operations allowed by policy | Other wards, other hospitals, HR onboarding, hospital admission |
| staff_nurse | Own profile, own attendance, own roster, assigned active patients and permitted handover acknowledgement | Other staff records, unassigned patients, admissions, roster administration, HR approvals |

## Mandatory tenant-isolation cases

For each role in Hospital A:

1. Read Hospital A records allowed by its role — expected allow.
2. Read Hospital B records using direct table filters, guessed UUIDs and RPC parameters — expected zero rows or authorization error.
3. Attempt INSERT/UPDATE/DELETE against Hospital B identifiers — expected denial.
4. Attempt Storage list/download/upload using Hospital B folder prefixes — expected denial.
5. Attempt privileged RPCs with Hospital B IDs — expected denial without side effects.

## Identity and invitation cases

- Same Auth user ID cannot acquire a second hospital profile or membership.
- A user with a Hospital A profile cannot accept a Hospital B invitation.
- Unverified email, expired invitation, replayed token and already-used token are rejected.
- Invitation email identity and authenticated account email must match.
- Hospital Supervisor request is stored using database role assistant_nursing_superintendent; the UI label remains Nursing Supervisor.
- Role assignment is rejected if the requester lacks the required authority or target hospital scope.

## Super Admin read-only cases

- Aggregate RPC returns only counts and department-level aggregates for its assigned hospital.
- No patient names, patient numbers, staff names, employee IDs, documents, attendance photos or clinical content appear.
- Direct REST reads and Storage object access are denied.
- INSERT, UPDATE, DELETE, attendance review, patient deletion and invitation/role mutation are denied.

## Evidence required to close the release gate

For each case record: synthetic user role, hospital, request/table/RPC, expected result, actual result, HTTP/SQL result, and test run ID. All eight roles must pass allow and deny tests. Cross-hospital denial must be demonstrated with two populated tenants, not inferred from a one-hospital production database.

Run this matrix only against the isolated Supabase test branch/project. A database-owner SQL session or a client-side role check is not valid JWT/RLS evidence.
