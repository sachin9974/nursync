# Architecture Runtime Integration Audit

Date: 2026-12-22
Branch: `architecture/nursync-modular-foundation`
Latest migration batch: role/tenant write guards, staff self-read isolation, assigned-ward boundaries, and twelve architecture foundations composed in the application runtime.

## Runtime composition

`js/application/runtime.js` is initialized by the authenticated dashboard only after `getProfile(session)` succeeds.

- Control Plane derives tenant context from the verified profile; Super Admin is excluded from hospital tenant context.
- Role policy catalog contains action-specific entries for all eight approved roles.
- Plugin Registry registers four trusted built-in metadata definitions. It does not load or execute remote code.
- Event Bus remains in-process and must not carry clinical payloads or act as a durable queue.
- Circuit breaker executes only allowlisted non-clinical read operations; it does not retry clinical writes.
- Cell router is present but has no active cell mappings.
- Workflow command contract validates identity and allowed transitions; it is not a persistent workflow engine.
- FHIR R4 mapper exports pure resource constructors for Organization, Location, Practitioner, PractitionerRole and Patient reference.
- AI knowledge context accepts only approved same-tenant policy/procedure/workflow-guide/FAQ content; no model or PHI integration is enabled.

## Application and data layer migration

Operational persistence was moved behind use cases and repositories for attendance, duty roster, patient directory/admissions, patient assignment, staff assigned patients, nursing structure, Ward Incharge assignment, HR document/profile review, Staff Nurse onboarding, employee reservations, nursing leadership requests/invitations, dashboard overviews and nursing handover. Employee ID linking now has a candidate row-locked atomic RPC for the staff and reservation updates. Handover acknowledgement now has a candidate authenticated RPC that commits the acknowledgement, patient/ward detail status, and parent handover status together while deriving the actor from `auth.uid()` and checking assigned-ward access. Recent application-layer guards now bind Staff Nurse attendance and assigned-patient reads to the linked staff record; constrain Ward Incharge roster create/update/delete and staff assignment to active assigned wards; validate Nursing Superintendent ward targets and patient-to-staff ward matching; validate nursing structure parent links and prevent deactivation of occupied beds; validate document/evidence upload paths and file types; and prevent handover event arguments from overriding authenticated tenant/actor identity.

Presentation modules continue to own DOM and interaction. A few Supabase Auth session lifecycle calls remain in page shells as authentication-port usage; all migrated domain persistence and Edge Function invocations route through application/data modules.

## Important authorization correction

- Super Admin is redirected away from individual attendance, patient and nursing-staff record pages.
- Super Admin action policies exclude row-level attendance, patient, staff, document and operational workflows.
- The Super Admin dashboard still depends on the aggregate-only RPC, which is not yet deployed to production.

## Not yet production capabilities

- No active multi-cell deployment or cell provisioning.
- No generic durable workflow engine, transactional outbox or dead-letter recovery.
- No FHIR server, endpoint, external exchange or patient synchronization.
- No AI model, retrieval pipeline or patient/staff data access.
- No production RLS remediation or branch deployment.

## Validation and release blockers

- Latest successful GitHub Actions run: 240 core tests and 15 Nursing Handover workflow tests passed, 0 failed; 111 JavaScript files validated; 169 relative JS imports and 180 local HTML assets/links checked; all 21 page source-weight budgets passed. Run: https://github.com/sachin9974/nursync/actions/runs/51060039259. The candidate SQL migrations are not executed by CI and remain un-applied.
- Authenticated eight-role / two-hospital negative-access tests have not been executed.
- Browser UI, camera/GPS, file upload, email delivery and logout regression have not been run end-to-end.
- Super Admin aggregate-only RLS/RPC/Storage remediation remains unapproved and unapplied.
- Production branch, GitHub Pages and live database remain unchanged.
