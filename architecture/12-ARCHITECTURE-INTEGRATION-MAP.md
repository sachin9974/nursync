# NurSync 12-Architecture Integration Map

Status: **12 foundations composed; feature migration and activation gates still in progress.**
Product boundary: NurSync is a Nursing Management System (NMS), not an HMS or EHR replacement.
Branch: `architecture/nursync-modular-foundation`
Production: no production deployment, migration application, external integration, or feature activation in this pass.

## 1. Twelve architecture foundations

| # | Architecture | Integrated implementation | Honest activation status |
|---|---|---|---|
| 1 | Control Plane | `js/core/control-plane.js` composed by `js/application/runtime.js` | Active for client tenant/feature coordination only; backend authorization remains authoritative |
| 2 | Composable Architecture | Role dashboards, feature modules and handover view-model/util modules | Integrated in role entry points; not every page has been fully decomposed |
| 3 | Clean Architecture | `js/application/use-cases/**`, `js/data/**`, `js/core/**` and core facades | Operational workflows, login/signup/logout/session/profile validation and invitation acceptance now route through application use cases and data repositories; presentation orchestration remains page-level and is being extracted incrementally with regression gates |
| 4 | Plugin-Based Architecture | `js/core/plugin-registry.js`, `js/core/plugin-executor.js`; four built-in metadata declarations registered by runtime | Metadata/dependency registry plus allowlisted trusted-local handler execution, declared-capability checks and tenant-scope assertion; no remote code loading or marketplace |
| 5 | Multi-Tenant SaaS | Hospital-scoped repositories/use cases, Control Plane and `tenant-scope.js` | Client consistency and query scoping integrated; Supabase RLS/Edge Functions remain the security boundary |
| 6 | Cell-Based Architecture | `js/core/cell-router.js` | Fail-closed tenant mapping with validated active/inactive/maintenance states and immutable snapshots; no active production mappings, provisioning, or multi-database topology |
| 7 | Event-Driven Architecture | `js/core/event-bus.js` and persisted handover audit events | In-process application events with listener diagnostics; handover audit persistence now propagates write failures to callers; still not a durable message bus or transactional outbox dispatcher |
| 8 | Durable Workflow Architecture | `js/application/workflows/workflow-contract.js` + `js/application/workflows/durable-workflow-engine.js` composed by runtime when a trusted store adapter is supplied | Transaction orchestration, idempotency replay handling, locked-state validation and transactional outbox contract implemented; production database adapter, unique constraints, retry/recovery worker and authenticated concurrency tests remain pending |
| 9 | Policy-as-Code | `js/core/role-policies.js` and `policy-catalog.js` | Eight-role action matrix with strict policy/role identifier validation, immutable snapshots and exhaustive allow/deny tests across all eight approved roles; UI metadata only, not a replacement for RLS or server checks |
| 10 | FHIR-Native Interoperability | `js/interoperability/fhir-r4-adapter.js` | Pure FHIR R4 (4.0.1) resource mappers; no FHIR endpoint, exchange, or patient synchronization |
| 11 | AI-Native Assistance | `js/ai/approved-knowledge-context.js` | Approved same-tenant non-clinical knowledge boundary; no model, retrieval endpoint, or PHI integration |
| 12 | Autonomic / Self-Healing | `js/core/circuit-breaker.js` and runtime `executeResilientRead` | Circuit breaker connected only to allowlisted non-clinical reads; no automatic retries of clinical writes |

## 2. Operational workflows migrated behind application/data layers

- Attendance: linked staff lookup, hospital/own attendance reads, approval queue, check-in/out RPCs, review RPC and photo upload; Staff Nurse reads derive the linked staff ID rather than trusting a caller-supplied ID. The attendance page uses the shared role-menu renderer, and Super Admin is redirected to the aggregate dashboard before any individual attendance query.
- Duty roster: assigned wards, departments, wards, shifts, staff, roster reads and roster writes; Ward Incharge create/update/delete operations are limited to assigned wards, and an empty assignment scope returns no roster rows.
- Patient management: patient directory, admission options, patient registration and admission creation. Staff Nurse is exposed to the read-only Patients/search route with registration/admission controls hidden; the shared role-menu renderer is the single navigation source.
- Patient allocation: Ward Incharge workspace, staff/ward/admission reads and assignment RPC; admission and active staff must resolve to the same assigned ward before the RPC is called.
- Staff self-service: own assigned patients are filtered by the linked Staff Nurse ID; onboarding profile/documents, uploads and submission include tenant/path/type/file-size checks.
- Nursing structure: floors, departments, rooms, wards, beds, status changes and room/ward relationship maintenance; parent references and record IDs are validated against the same hospital, and occupied beds cannot be deactivated.
- Ward assignment: Ward Incharge's ward/staff workspace, assignment and unassignment; Nursing Superintendent target incharges and ward IDs are validated against the hospital.
- HR: staff documents, document verification, HR-only Nursing Profile, pending profile review and signed document preview; preview paths are checked for tenant and traversal boundaries.
- Employee IDs: reservation and listing via trusted Edge Functions; linking an existing staff account now delegates both staff-row and reservation-row writes to a row-locked, service-role-only atomic database RPC. The RPC and Edge Function integration are branch-only and have not been applied to production.
- Nursing leadership: Nursing Superintendent ward assignment, own supervisor-request history, Hospital Admin request review and role invitation lists.
- Nursing handover: draft creation, patient/ward save, submit, assigned admissions, incoming review, acknowledgements, progress, alerts, history, leader monitoring and nurse duty context; event actor and hospital IDs are pinned to the authenticated profile. Acknowledgement insert, patient/ward acknowledgement status, and parent handover status now run in one authenticated RPC transaction; it derives the Staff Nurse from `auth.uid()`, verifies active linked staff and ward assignment, and prevents duplicate ward acknowledgement. This candidate migration is branch-only.
- Authentication and invitations: Supabase sign-up/sign-in/sign-out/session/profile reads are isolated in `js/data/auth-repository.js`; validation and invitation acceptance orchestration live in application use cases, exposed through stable core facades for existing pages.
- Dashboard: HR/NS/Staff Nurse/Super Admin overview reads and dashboard Edge Function gateway.

Presentation modules remain responsible for DOM rendering and user interaction. Repositories own persistence calls; use cases own role and tenant preconditions. Supabase RLS, RPC authorization and Edge Function checks must still independently enforce every access.

## 3. Protected product and authorization rules

- Exactly eight approved roles: `super_admin`, `hospital_admin`, `hr_manager`, `nursing_superintendent`, `deputy_superintendent`, `nursing_supervisor`, `ward_incharge`, `staff_nurse`. `quality_manager` is not an application role.
- Super Admin is intended to be read-only and aggregate-only. This is not yet enforced in the live database: the read-only policy audit found broad manager/clinical-leader helper access, an explicit patient-row policy, and staff-document/Storage access. The draft remediation is not deployed. No individual patient, staff, attendance, document, audit, employment-history, roster, admission or ward-assignment rows; no operational writes or approvals.
- Hospital Admin invites Nursing Superintendent.
- Nursing Superintendent requests Nursing Supervisor; Hospital Admin reviews the request.
- Nursing Superintendent directly manages Deputy Superintendent and Ward Incharge.
- HR employee onboarding and document verification remain separate HR workflows.
- Nursing handover remains nursing staff handover only.
- Client policies, feature flags, tenant guards, hidden navigation and circuit breakers never replace backend authorization.

## 4. Activation gates still open

- [ ] Authenticated eight-role / two-hospital positive and negative matrix against a staging environment.
- [ ] Complete Super Admin aggregate-only RLS, RPC, Storage, grants/views and SECURITY DEFINER remediation; the new static draft guard does not replace authenticated role/tenant negative tests.
- [ ] Apply and validate the separate least-privilege grant remediation: remove anonymous public-schema table grants, browser TRUNCATE/TRIGGER/REFERENCES, and permissive future-object defaults for `postgres`/`supabase_admin`.
- [ ] Apply and validate the candidate atomic Employee ID link and atomic Handover acknowledgement migrations in a cost-approved staging environment; run authenticated concurrency, duplicate-acknowledgement, and role/tenant negative tests.
- [ ] Browser regression for all role navigation, logout, session restore, forms and uploads.
- [ ] Performance tests for cold load, repeat navigation and degraded network.
- [ ] Production transactional workflow-store adapter, database uniqueness/locking, outbox dispatcher, idempotency, retry and recovery tests.
- [ ] FHIR implementation guide/profile selection, conformance validation and hospital approval.
- [ ] AI model/retrieval evaluation, privacy review, prompt-injection tests and human review.
- [ ] Cell isolation, backup/restore, observability, failover and cost ownership.

## 5. Latest source validation

Latest successful current-head CI run: [PR Run #700](https://github.com/sachin9974/nursync/actions/runs/51329339411) and [push Run #699](https://github.com/sachin9974/nursync/actions/runs/51329323822) both passed every workflow step on exact head `59b8ed352ef16e67d03928f8d9ba6e317ddd2b31`. The workflow completed JavaScript syntax checks, all core unit tests, local imports/assets/approved-role validation, import-graph audit, Nursing Handover role/tenant checks, and page-weight audit. The latest prior explicit count was 321 core unit tests and 15 Handover role/tenant checks; the current runs are green on the newer exact head. Nursing Handover initial JS+CSS assets total 188,353 bytes (86% of the configured combined budget). The aggregate RPC staging validator checks SECURITY DEFINER, STABLE volatility, jsonb return type and an empty search_path. The policy validator trips on common unconditional-true OR patterns, but remains a text heuristic rather than a SQL parser. The atomic handover acknowledgement candidate rejects duplicate patient acknowledgements, counts distinct patient rows, and now requires exactly one active linked Staff Nurse row for the authenticated user. The plugin executor is composed by the runtime, and invitation acceptance uses one canonical application workflow. CI validates source and static migration guards only; it does not execute candidate SQL migrations against a staging database.

## 6. Release blockers and deployment boundary

The live Supabase policy audit identified Super Admin access to individual operational rows through manager/clinical-leader helpers and explicit table/Storage policies. The remediation remains a candidate draft. The attendance RPC guard migration is also branch-only. Neither is applied to production.

There is only one live Supabase project in the known setup. A staging project/branch may incur cost and must not be created without a quote and explicit cost approval. No live database changes, production branch merge, or GitHub Pages deployment are part of this migration pass.

## 7. Execution focus — scope freeze

To prevent endless expansion, the next implementation pass is limited to the existing release gates above. No new architecture, feature, role, dashboard card, external integration, or infrastructure topology is to be introduced during this pass.

Execution order:
1. Finish the Super Admin aggregate-only boundary using the already identified tables, helper functions, grants, views, RPCs and Storage policies. Do not widen the scope beyond verified access paths.
2. Validate the existing least-privilege grants draft and the two existing atomic workflow migrations; preserve current non-Super-Admin role behavior.
3. Run the consolidated eight-role / two-hospital authorization matrix in a cost-approved staging environment. Until then, report these items as unverified rather than creating more speculative remediation.
4. Run one consolidated browser and performance regression pass against the existing workflows; fix only reproducible regressions.
5. Freeze the 12-architecture foundation. Durable workflow engine, FHIR exchange, AI model integration and cell provisioning remain future activation decisions, not reasons to keep adding code to this delivery pass.

Completion reporting must separate: (a) verified passing source tests, (b) verified staging/database tests, (c) production deployment state, and (d) deferred capabilities. A passing static test must never be described as a live security or end-to-end test.
