# Architecture Runtime Integration Audit

Date: 2026-12-22
Branch: `architecture/nursync-modular-foundation`
Latest migration batch: role/tenant write guards, staff self-read isolation, assigned-ward boundaries, and twelve architecture foundations composed in the application runtime.

## Runtime composition

`js/application/runtime.js` is initialized by the authenticated dashboard only after `getProfile(session)` succeeds.

- Control Plane derives tenant context from the verified profile; Super Admin is excluded from hospital tenant context.
- Role policy catalog contains action-specific entries for all eight approved roles.
- Plugin Registry registers four trusted built-in metadata definitions. The allowlisted local Plugin Executor exists and is unit-tested, but the runtime has no enabled production handlers; it does not load or execute remote code.
- Event Bus remains in-process and must not carry clinical payloads or act as a durable queue.
- Circuit breaker executes only allowlisted non-clinical read operations; it does not retry clinical writes.
- Cell router is present but has no active cell mappings.
- Workflow command contract and durable workflow engine now implement idempotency replay, locked-state validation and transactional outbox orchestration when an injected trusted store is supplied. No production database adapter, outbox dispatcher, retry/recovery worker or authenticated concurrency validation is enabled.
- FHIR R4 mapper exports pure resource constructors for Organization, Location, Practitioner, PractitionerRole and Patient reference.
- AI knowledge context accepts only approved same-tenant policy/procedure/workflow-guide/FAQ content; no model or PHI integration is enabled.

## Application and data layer migration

Operational persistence was moved behind use cases and repositories for attendance, duty roster, patient directory/admissions, patient assignment, staff assigned patients, nursing structure, Ward Incharge assignment, HR document/profile review, Staff Nurse onboarding, employee reservations, nursing leadership requests/invitations, dashboard overviews and nursing handover. Login, sign-up, logout, session/profile validation and invitation acceptance are also routed through auth/invitation repositories and application use cases. Employee ID linking now has a candidate row-locked atomic RPC for the staff and reservation updates. Handover acknowledgement now has a candidate authenticated RPC that commits the acknowledgement, patient/ward detail status, and parent handover status together while deriving the actor from `auth.uid()` and checking assigned-ward access. Recent application-layer guards now bind Staff Nurse attendance and assigned-patient reads to the linked staff record; constrain Ward Incharge roster create/update/delete and staff assignment to active assigned wards; validate Nursing Superintendent ward targets and patient-to-staff ward matching; validate nursing structure parent links and prevent deactivation of occupied beds; validate document/evidence upload paths and file types; and prevent handover event arguments from overriding authenticated tenant/actor identity.

Presentation modules continue to own DOM and interaction. A static source guard now rejects direct Supabase persistence/RPC/Storage/Edge Function calls outside the data layer; page controllers pass the configured Supabase adapter into use cases, which delegate persistence to repositories.

## Super Admin aggregate-only: live database findings (read-only audit)

The live project's `pg_policies` and helper definitions were inspected without changing database state. The audit confirms the UI restriction is not yet a backend security boundary:

- `nms_is_manager()` currently includes `super_admin`. Its permissive SELECT policies expose hospital-scoped rows in `audit_logs`, `duty_rosters`, `nursing_staff`, `nursing_staff_ward_assignments`, `profiles`, `staff_attendance`, and `staff_employment_history`.
- `nms_is_clinical_leader()` currently includes `super_admin`, and the admissions read/insert/update policies call it.
- `patients` has an explicit `NMS super admin read assigned hospital patients` SELECT policy.
- `staff_documents` and Storage's `staff-documents` HR-read policies explicitly include `super_admin`.
- Storage attendance-photo and staff-photo view policies call `nms_is_manager()`; the manager photo-upload policy also calls it.
- `nms_is_operational_manager()` does not include `super_admin`; the handover access helper is restricted to `staff_nurse`.
- The read-only helper scan also found `nms_can_manage_patient_assignment()` explicitly restricted to `ward_incharge`, and `nms_can_read_staff_ward_assignment()` limited to the caller's linked staff record or active Ward Incharge assignment. `nms_create_role_invitation()` contains the intended Super Admin-to-Hospital Admin invitation path, but its database RPC EXECUTE grant is `service_role` only; its caller/Edge Function boundary still belongs in the staging review.
- The existing draft removes Super Admin from manager/clinical-leader helpers and removes the explicit patient/document/storage access paths. A separate read-only staging assertion script now checks helper definitions, aggregate RPC grants, sensitive policy definitions and RLS coverage: `architecture/drafts/SUPER-ADMIN-AGGREGATE-ONLY-VALIDATION.sql`. It remains incomplete until every remaining policy, table grant, view, RPC and SECURITY DEFINER function is reviewed and authenticated negative tests pass.

Therefore, the existing UI action-policy metadata does **not** prove Super Admin is aggregate-only at the database layer. The aggregate summary RPC is not deployed, and direct row access is still a release blocker.

## Live database table-grant verification (read-only)

A fresh read-only query of `information_schema.role_table_grants` confirmed that both `anon` and `authenticated` currently have `TRUNCATE`, `TRIGGER`, and `REFERENCES` privileges on these nine public tables: `nursing_beds`, `nursing_buildings`, `nursing_floors`, `nursing_patient_assignments`, `nursing_rooms`, `nursing_staff_ward_assignments`, `staff_document_types`, `staff_documents`, and `staff_employment_history` (54 role/table/privilege rows total).

This is a confirmed least-privilege grant finding, not proof that anonymous users can currently read or alter rows: RLS is enabled on all inspected public base tables, and table grants, policies, function execution, and actual JWT behavior must be assessed separately. No grant was changed. The earlier proposed remediation remains a candidate and must be validated against application workflows before any migration is promoted.

## Not yet production capabilities

- No active multi-cell deployment or cell provisioning.
- No production durable workflow-store adapter, transactional outbox dispatcher or dead-letter recovery; only the optional transactional engine contract is implemented.
- No FHIR server, endpoint, external exchange or patient synchronization.
- No AI model, retrieval pipeline or patient/staff data access.
- No production RLS remediation or branch deployment.

## Validation and release blockers

- Latest successful GitHub Actions run: [Run #548](https://github.com/sachin9974/nursync/actions/runs/51110296913) passed JavaScript syntax, core unit tests, local import/page asset/role validation, import-graph audit, handover role/tenant checks and page-weight audit. Earlier full-count baseline: 241 core tests and 15 Nursing Handover workflow tests passed, 0 failed; 111 JavaScript files validated; 169 relative JS imports and 180 local HTML assets/links checked; all 21 page source-weight budgets passed. Candidate SQL migrations are not executed by CI and remain un-applied.
- Authenticated eight-role / two-hospital negative-access tests have not been executed; the validation SQL is a staging checklist/assertion script, not evidence of a successful live security test.
- Browser UI, camera/GPS, file upload, email delivery and logout regression have not been run end-to-end.
- Super Admin aggregate-only RLS/RPC/Storage remediation remains unapproved and unapplied.
- Production branch, GitHub Pages and live database remain unchanged.
