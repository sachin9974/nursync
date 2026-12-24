# Phase 2 — Multi-Tenant + Control Plane Design

Status: PHASE 2 FEATURE BRANCH COMPLETE — final CI PASS; production integration remains disabled pending separate authorization.

Parent foundation: `nursync-2.0/fresh-foundation`  
Phase 2 branch: `nursync-2.0/phase-2-tenant-control-plane`

## 1. Goal and boundary

Support multiple independent hospitals on one NurSync (Nursing Management System) platform. The platform control plane manages hospital tenancy and platform-level metadata. Each hospital tenant owns its nursing operations, staff records, patient/admission records, ward structure, attendance, roster, handover, and hospital policy configuration.

This phase establishes isolation and control-plane contracts. It does not implement clinical workflows, change existing role permissions, or convert NurSync into a general Hospital Management System.

## 2. Non-negotiable trust rules

1. Tenant identity is resolved from a verified authenticated session and an active hospital membership. A browser field, URL parameter, local storage value, or request body cannot establish tenant identity.
2. Every tenant-owned read, write, background job, event, cache entry, file operation, and export is tenant-scoped.
3. Missing, ambiguous, inactive, or mismatched tenant context fails closed.
4. Server-side authorization is mandatory. Hiding a menu or button is not a security boundary.
5. One login identity/account is permanently associated with exactly one hospital tenant for its NurSync access. Multi-hospital membership and hospital switching are not supported. Access is allowed only for that account's one hospital after active membership validation.
6. Tenant-owned records are never exposed to another tenant. No cross-tenant patient/staff search.
7. Audit records include tenant, actor, action, target reference, outcome, timestamp, and correlation reference; avoid copying sensitive clinical content into platform-wide logs.
8. Platform-level visibility does not grant hospital operational access.

## 3. Control plane responsibilities

The control plane is limited to:
- Hospital tenant registry and stable tenant identifier.
- Tenant lifecycle metadata and status.
- Tenant-level configuration metadata and configuration version history.
- Hospital activation/suspension administration and auditable reason.
- Verified membership/tenant association metadata.
- Platform health and aggregate operational counts only.

The control plane must not become a second source of truth for patient, employee, attendance, roster, handover, or clinical records. Those remain inside their owning hospital modules.

## 4. Hospital tenant lifecycle — proposed workflow

Proposed states:
`draft → pending_verification → active → suspended → active`; terminal closure is `closed`.

Proposed transitions:
- Create registry entry: platform operator with `tenant.create` registers a draft tenant with an immutable tenant ID and verified onboarding contact.
- Submit verification details: hospital onboarding contact supplies required details.
- Verify: authorized platform action with recorded outcome and reason.
- Activate: only after verification and minimum configuration checks pass.
- Suspend: authorized platform action with mandatory reason; tenant operations are blocked without deleting hospital data.
- Reactivate: authorized platform action after checks pass; record reason and audit event.
- Close: Hospital Admin requests closure and chooses export requested/declined; any requested export is recorded complete before separate platform closure approval. Closing is a terminal state, not a hard delete or automatic data erasure.

These are the approved target lifecycle rules; they are not live behavior until implementation and deployment are separately authorized.

#### Approved policy — verification and lifecycle authority

- **Evidence:** legal hospital registration/licence or equivalent government-issued establishment proof; official hospital name and operating address; and proof that the submitting contact is authorized to represent the hospital. Collect only what is necessary for verification.
- **Verify/activate:** a designated platform verification operator reviews evidence and records the outcome, actor, timestamp, and reason. No self-verification by the applicant and no automatic activation solely because a form was submitted.
- **Suspend:** designated platform authority only, with a mandatory reason and an auditable event. Provide a clear tenant status and support/contact route; do not erase tenant data.
- **Reactivate:** designated platform authority after the blocking issue is resolved and required checks are repeated.
- **Close:** hospital-authorized closure request plus separate platform approval. Preserve an export opportunity and an auditable closure record; no immediate hard deletion.

The evidence references are verified against the hospital tenant and evidence category before submission is accepted. The exact evidence checklist and named platform operator assignment must be configured before tenant activation is enabled.

## 5. Membership and tenant-context workflow — proposed

1. One login identity/account is linked to exactly one hospital tenant only. A single account cannot hold memberships in multiple hospitals and cannot switch hospital context.
2. Membership links that identity to its one tenant and one or more explicitly assigned hospital roles.
3. Membership states are proposed as `invited`, `active`, `suspended`, and `revoked`.
4. Invitations are tenant-bound and role-bound; accepting an invitation cannot change the tenant or grant a broader role.
5. A session obtains tenant context only after server-side membership validation.
6. No active membership means deny access to tenant data.
7. Revocation or suspension must take effect on subsequent authorized requests; cached membership cannot silently preserve access.
8. A person requiring access to a different hospital must use a separately provisioned account; account reuse or cross-tenant switching is not supported.
9. Hospital Admin manages only the memberships and roles already delegated to Hospital Admin by the approved role workflow. No role escalation is implied here.

### Confirmed invitation and approval ownership

The following existing NurSync workflow decisions are binding tenant-scoped rules:

- **Designated platform operator → Hospital Admin:** a platform operator with the exact invitation capability invites the registered onboarding contact as Hospital Admin. The hospital `super_admin` role remains aggregate-read-only and does not receive platform operator authority.
- **Hospital Admin → Nursing Superintendent:** Hospital Admin manages the Nursing Superintendent invitation/request for that hospital.
- **Nursing Superintendent → Nursing Supervisor:** Nursing Superintendent submits the Nursing Supervisor request; Hospital Admin approves or rejects it.
- **Nursing Superintendent → Deputy Superintendent and Ward Incharge:** Nursing Superintendent manages these assignments directly; Hospital Admin is not inserted as an extra approver.
- **HR Manager → nursing employees:** HR Manager owns nursing employee onboarding, employee-ID reservation, profile/document verification within that hospital.
- **Staff Nurse and Ward Incharge accounts:** onboarding remains within the hospital's approved HR/staff workflow; no platform-wide cross-hospital invitation authority is implied.

All invitations are bound to the one hospital tenant and the exact role requested. The designated platform operator may invite the registered onboarding contact as the initial Hospital Admin while the tenant is draft/pending verification; that account receives onboarding-only access until activation. Other invitations require an active tenant. Acceptance must not silently grant another role. The above preserves existing delegation; this phase does not add role escalation or new approval steps.

## 6. Role and control-plane boundaries

- **Super Admin:** platform-level hospital registry and aggregate hospital counts only. Read-only aggregate view for hospital-level totals and approved operational counts. No patient/staff record access and no create/edit/delete/approve/reject action inside hospital operations.
- **Hospital Admin:** manages that hospital's permitted configuration and hospital-level administration; cannot view or administer another tenant.
- **HR Manager:** nursing workforce and profile/document work only within the assigned hospital.
- **Nursing Superintendent, Deputy Superintendent, Nursing Supervisor, Ward Incharge, Staff Nurse:** remain governed by the already approved nursing role and workflow matrix; their access is tenant-scoped and ward/department-scoped where applicable.

This phase does not add new roles or silently alter any existing role's menu, permissions, or approval authority.

## 7. Tenant configuration model — proposed

Configuration is tenant-owned and versioned. Candidate configuration domains:
- Hospital identity and display settings.
- Department, floor, ward, room, and bed structure references.
- Nursing shift/roster settings.
- Attendance rules and exception settings.
- Nursing workflow settings and designated approver references.
- Optional feature/plugin entitlements.

Implemented field allowlists (unknown fields are rejected):
- `hospital_identity`: legalName, displayName, registrationNumber, address, contactPhone, contactEmail, logoAssetId.
- `hospital_structure`: floors, departments, wards, rooms, beds.
- `nursing_policy`: handoverAcknowledgementRequired, handoverFields, medicationRiskLevels, patientAssignmentRules.
- `roster_policy`: shifts, lateAfterDutyStart, rosterPublicationLeadHours, maxConsecutiveNightShifts.
- `attendance_policy`: checkInWindowMinutes, checkOutWindowMinutes, lateGraceMinutes, approvalRequiredForCorrections.
- `hr_workflow`: temporaryIdPrefix, permanentIdPrefix, requiredDocuments, experienceProofRequired, relievingLetterRequired.

Hospital Admin may publish the permitted tenant configuration domains. Nursing Superintendent and HR Manager may publish only their delegated domains when a server-controlled tenant delegation flag is explicitly enabled by Hospital Admin. Values are JSON-only, deeply copied/frozen, and version publication uses a transaction-scoped lock to avoid duplicate versions.

Rules:
- A hospital can change only its own permitted configuration.
- A configuration update creates a new version; no silent overwrite of historical configuration.
- Published configuration has an effective timestamp and actor/audit reference.
- Configuration changes do not rewrite historical attendance, roster, handover, or patient records.
- Global platform defaults are templates only; tenant overrides are explicit and tenant-scoped.

#### Approved policy — tenant configuration ownership

- **Hospital Admin:** hospital identity/display details, floor/department/ward/room/bed master structure, and hospital-level configuration delegated to the role.
- **Nursing Superintendent:** nursing operational policy proposals such as shift patterns, roster rules, attendance exception rules, and nursing workflow settings, within Hospital Admin-approved hospital policy.
- **HR Manager:** nursing workforce/profile/document workflow settings only where explicitly delegated; cannot change patient-care or nursing approval policy.
- **Platform Super Admin:** platform-wide defaults/templates and tenant lifecycle metadata only; cannot silently override a hospital's published operational policy.

A change must be previewed, explicitly published by the authorized hospital role, versioned, timestamped, and audited. These role boundaries are approved as the target ownership model. Implementation must still enforce explicit field-level permissions and must not grant broader access by implication.

## 8. Data and integration boundaries

Phase 2 may define contracts and test fixtures, but must not:
- Alter production Supabase schemas, RLS, policies, functions, secrets, or data.
- Provision or migrate live hospital tenants.
- Change authentication provider or invitation delivery.
- Deploy to the live GitHub Pages site.
- Add cross-tenant analytics over identifiable records.
- Create microservices or duplicate authoritative business data.

Any later persistence/RLS integration must be separately reviewed against the tenant threat model and tested in an isolated environment before production approval.

## 9. Required failure and abuse tests

- Missing tenant context is denied.
- Forged tenant ID in URL/body/header cannot switch tenant.
- User with membership in Hospital A cannot read/write Hospital B data.
- Suspended/revoked membership is denied.
- Suspended tenant blocks tenant operations without deleting data.
- Invitation for Hospital A cannot be accepted as Hospital B membership.
- Role escalation through invitation payload or client-side edits is denied.
- Cache, event, background job, file, export, and read-model keys include tenant scope.
- Tenant A configuration updates cannot affect Tenant B.
- Platform Super Admin aggregate view cannot retrieve identifiable patient/staff records.
- Audit entries are tenant-scoped and do not leak clinical payloads.

## 10. Phase 2 completion gates

Phase 2 is complete only when:
1. Tenant lifecycle and membership workflows are approved.
2. Control-plane and tenant-context contracts are documented.
3. Isolation boundaries are enforced in the application architecture (not UI-only).
4. Automated cross-tenant negative tests pass.
5. Configuration versioning and audit behavior are tested.
6. Architecture verification, test suite, syntax checks, and CI pass on one final commit.
7. No production database, RLS, or live deployment is changed without a separate explicit approval.

## 11. Approval record and remaining activation prerequisites

The following decisions have been approved for the Phase 2 feature branch:
- Hospital verification evidence and who can verify/activate/suspend/reactivate/close a tenant.
- **Confirmed decision — one account, one hospital:** one login identity is linked to exactly one hospital; no multi-hospital membership or hospital switching. A separate account is required for another hospital.
- ~~Who may invite each hospital role.~~ **Resolved:** invitation and approval ownership is recorded in Section 5; existing delegation is preserved.
- Tenant configuration ownership and field allowlists are implemented in the control-plane service; hospital-level field values remain tenant-owned.
- Tenant closure, retention, and export policy.

The verification evidence checklist and lifecycle authority are approved. A named platform verification operator, deployment-specific evidence storage controls, and hospital-approved retention/export durations remain activation prerequisites and must be configured before any tenant is activated. No live production changes are authorized by this approval. Phase 2 implementation is confined to this feature branch; Phase 1 remains the verified production-safe baseline.


## 12. Phase 2 implementation record

Implemented on this feature branch:

- `assets/js/security/tenant-access.js`: resolves active tenant context from a trusted authenticated identity and exactly one membership; denies missing, multiple, revoked, mismatched, or suspended membership/tenant context; also exposes a restricted Hospital Admin onboarding context for draft/pending-verification tenants that permits verification submission only.
- `assets/js/modules/tenant-control-plane.js`: draft tenant registration, tenant-owned evidence submission and separate platform verification review, verification-before-activation, designated platform-operator capabilities, reasoned suspension/reactivation, Hospital Admin closure requests, export completion/decline record, separate platform closure approval, terminal close, tenant-scoped configuration publishing, field allowlists, deep immutable JSON snapshots, transaction-scoped row locks, and audit writes.
- `assets/js/modules/tenant-invitations.js`: role/tenant-bound invitation, verified-email acceptance, one-account/one-hospital enforcement, Nursing Supervisor request/approval, expiry, revocation, replay protection, and transactional audit.
- `assets/js/core/ports.js`: trusted identity, actor, membership, tenant, configuration, evidence, invitation, supervisor request, token, ID, audit, and unit-of-work ports.
- `docs/security/tenant-integration-contract.md`: server trust boundary, tenant persistence isolation, RLS requirements, and negative integration matrix.
- `tests/phase-2.test.js` and `tests/phase-2-invitations.test.js`: positive and negative tests for one-hospital membership, malformed/unknown roles, cross-tenant selection, inactive membership/tenant, verification, designated platform capabilities, closure approval, configuration role scope/versioning/field allowlists/immutability, invitation authority, supervisor approvals, verified email, expiry, revocation, replay/concurrent acceptance, and rollback on audit failure.
- Architecture verification now requires the Phase 2 modules and tests.

Security boundary: these are domain/application services, not a standalone browser security solution. Hospital `super_admin` remains aggregate-read-only and is not a tenant lifecycle operator; lifecycle actions require a separately designated platform operator with the exact action capability. Lifecycle/configuration and invitation/membership persistence plus audit recording run inside one required unit-of-work transaction. Mutations that can race use transaction-scoped row locks; production adapters must implement these locks and database uniqueness constraints. Production adapters must derive identity and actor claims from a verified server-side session, enforce authorization in server-side endpoints and database RLS, and must never trust client-supplied actor, hospital, or role fields. No browser storage, URL, or request-body value may establish tenant identity.

Verification: GitHub Actions run `51565711262` on commit `0cf869cfa84f4e933feb896f5388e9b180707594` passed architecture verification, all 53 automated tests (53 passed, 0 failed), and JavaScript parsing. The final docs-only commits after code implementation were also CI-checked.

Not implemented or authorized: production Supabase schema/RLS/functions/secrets/data changes, production adapter wiring, live provisioning, and GitHub Pages deployment. These domain services are not a standalone browser security solution. Production adapters must be built and tested against an isolated database with two or more tenants, then reviewed and separately approved before production use.


## 13. Invitation and membership implementation

The invitation workflow is implemented as a server-domain contract on this branch:

- Designated platform operator capability `tenant.invitation.hospital_admin.create` is required to invite Hospital Admin. The hospital `super_admin` role is not a platform operator and remains aggregate-read-only.
- Hospital Admin invites Nursing Superintendent.
- Nursing Superintendent directly invites Deputy Superintendent and Ward Incharge.
- Nursing Superintendent requests Nursing Supervisor; only the same-hospital Hospital Admin can approve/reject. Approval issues the Nursing Supervisor invitation in the same transaction.
- HR Manager invites Staff Nurse through the employee onboarding boundary.
- Acceptance requires a verified identity-provider email claim that exactly matches the normalized invitation email.
- All membership states are checked for both identity and verified email. Existing, suspended or revoked membership prevents reuse in another hospital.
- Membership receives exactly one immutable invited role and one immutable hospital ID.
- Invitation token digests are persisted; raw tokens are only returned to the trusted server delivery boundary. Seven-day expiry, revocation, one-time acceptance and replay denial are implemented.
- Invitation acceptance, supervisor review and revocation use transaction-scoped row-lock ports. The production adapter must implement database row locks and unique constraints; the in-memory test adapter is not a production substitute.

## 14. Explicit production boundary

Phase 2 branch completion means the policy, domain services, adapter contracts, negative tests and CI verification are complete. It does not mean production isolation is active. No Supabase production schema, RLS, function, secret, account, invitation, tenant data, live Pages deployment, or main-branch change is included. A separately authorized isolated-database integration phase is required before any hospital onboarding or production activation.


## 15. Verification scope and remaining release gates

The Phase 2 branch CI proves the domain/control-plane architecture checks, 53 automated tests, and JavaScript syntax parsing. It does **not** claim that all 20 full-product release gates have passed. HTML/CSS validation, full import/performance audit, browser/viewport regression, complete patient/HR/roster/handover end-to-end flows, and real-database Supabase RLS/isolation tests are outside this Phase 2 domain branch and remain NOT RUN or NOT IMPLEMENTED. In particular, no production RLS claim is made. These must be completed in the later isolated integration/release phase before any hospital production onboarding.
