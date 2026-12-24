# Phase 3 Integration Status

Branch: `architecture/nursync-phase-3-integration`

## Integrated on the current application branch

- Carried the Phase 1/2 architecture contracts onto a branch based on the latest `main`, without merging the Phase 2 branch wholesale (its diff removes current application pages and styles).
- Added the twelve-module manifest, dependency validation, tenant lifecycle and invitation domain contracts, typed ports, event/runtime primitives, security helpers, workflow contracts, documentation, and their tests.
- Wired the validated module catalog into the existing `createNurSyncRuntime()` composition root. This is metadata/contract integration; tenant persistence adapters and production workflows are not falsely marked as live.
- Extended source validation and import-graph checks to include `assets/js` and `assets/css`.
- Extended CI to parse modular architecture JavaScript and run the Phase 2 architecture verifier/tests on `architecture/**` branches.

## Current live Supabase read-only audit (2026-12-24)

Project: `nms-hospital-management` (`ap-south-1`).

- Public tables: 31; RLS enabled: 31; RLS disabled: 0.
- Two tables have no client RLS policies: `notification_outbox` and `staff_id_reservations`. Current grants show these are not exposed to `anon`/authenticated clients; notification outbox is server-side.
- Forty public SECURITY DEFINER functions exist; 23 are executable by `authenticated`; none is executable by `anon`; all have a fixed `search_path`. The 23 include narrow RLS helpers, authenticated attendance/patient-assignment/document-review RPCs, and the aggregate-only Super Admin summary. The reviewed destructive patient purge/delete RPCs explicitly require an active Hospital Admin and derive the target hospital from that profile. Remaining caller/role/tenant behavior still needs real JWT tests before release.
- Anonymous table grants remain on nursing structure, nursing staff ward assignments, staff document types/documents and employment-history tables. RLS still applies, but grants are broader than the intended authenticated-only app model and should be revoked only after isolated compatibility tests.
- The active database role constraint, Edge Function allowlist, and application auth allowlist contain the same eight role identifiers, including `assistant_nursing_superintendent`. The live Nursing Supervisor request/approval RPC actually creates an `assistant_nursing_superintendent` invitation. The Phase 2 domain contract uses the display/workflow label `nursing_supervisor`; Phase 3 must treat this as a label-to-role mapping, not create a ninth database role.
- The live `profiles` table has one row per Auth user ID (primary key) and every current profile has a non-null `hospital_id`. Invitation acceptance checks that the verified email and Auth user ID have no existing profile before creating the single hospital-bound profile. One live hospital is present, so two-hospital isolation cannot be demonstrated against the current production dataset.
- All three Storage buckets (`attendance-photos`, `staff-documents`, `staff-photos`) are private. Their object policies scope reads/writes by authenticated role, hospital folder, and linked staff identity; Super Admin is explicitly excluded from object reads.

## Additional release preflight findings (2026-12-24)

A second read-only pass identified two schema/grant blockers that were not visible from row counts alone:

- profiles.hospital_id is nullable at the schema level. All six current profiles have a hospital_id, and profiles.id is the Auth user primary key, but the one-account/one-hospital invariant is not enforced for future rows.
- Eight public tables retain 64 broad table-level privilege grants for anon (8 privileges per table, including Postgres 17 MAINTAIN): nursing_beds, nursing_buildings, nursing_floors, nursing_rooms, nursing_staff_ward_assignments, staff_document_types, staff_documents, and staff_employment_history. There are currently no anon/PUBLIC RLS policies, so these grants do not currently expose rows through RLS, but the broad grants (including TRUNCATE) violate least privilege and must be reviewed/revoked in an isolated migration after compatibility tests.
- Storage object policies are authenticated-only, all three buckets are private, and each object policy explicitly excludes Super Admin.
- The eight database roles are consistent across the profile role constraint and Edge Function allowlist. The UI workflow label "Nursing Supervisor" maps to assistant_nursing_superintendent; no ninth database role should be added.

A read-only SQL contract harness now checks these invariants and was executed against the live project without changing data. It correctly failed only on the two confirmed blockers: 64 anon grants across eight tables (including MAINTAIN), and nullable profiles.hospital_id. RLS coverage, absence of anon policies, server-only table grants, eight-role constraint, no anon-executable SECURITY DEFINER functions, Auth/role/tenant binding on all 23 authenticated-callable SECURITY DEFINER functions, fixed search_path, private Storage buckets, Storage role boundaries, and Super Admin aggregate RPC checks passed. It is not a substitute for JWT tests.

## Remediation artifacts prepared

- Draft-only SQL candidate: supabase/drafts/phase3-tenant-hardening-candidate.sql. It enforces profiles.hospital_id NOT NULL after a fail-closed NULL precheck and revokes only anon privileges from the eight audited tables. It is outside supabase/migrations and has NOT been applied.
- Role/JWT test plan: docs/verification/phase-3-jwt-test-matrix.md. Covers all eight database roles, two populated hospital tenants, Storage, RPC, invitations, replay/expiry, Super Admin aggregate-only access and explicit denial cases.
- Automated Node tests verify the SQL contract harness is read-only, the hardening candidate remains draft-only, and the eight-role test matrix is complete.

## Release gates not proven

- No isolated Supabase test project or two-hospital test dataset was available during this pass. A fresh read-only audit reconfirmed 64 anon grants across the same eight tables, zero profiles with NULL hospital_id, and hospital_id remains schema-nullable. Supabase currently has no development branches. Creating a branch requires a cost quote and explicit cost/organization confirmation, so no paid branch was created.
- SQL connector sessions run as the database owner and have no authenticated `auth.uid()`; they cannot prove real JWT RLS behavior.
- Authenticated role matrix, two-hospital REST/Storage/RPC isolation, browser/device E2E, Edge Function end-to-end, and deployment regression remain NOT RUN. The full eight-role/two-hospital test matrix is documented at docs/verification/phase-3-jwt-test-matrix.md.
- No production migration, grant, policy, function, secret, user, or data was changed. No frontend deployment or merge to `main` was performed.

## Decision

**Production release remains BLOCKED.** Do not merge or deploy until the 20 verification gates have real evidence, role mapping is resolved, and all tenant/RLS tests pass on an isolated environment. This branch is a safe integration candidate, not a production approval.
