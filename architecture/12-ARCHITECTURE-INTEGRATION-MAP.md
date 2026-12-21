# NurSync 12-Architecture Integration Map

Status: Architecture coordination document — isolated branch only
Product boundary: NurSync is a Nursing Management System (NMS), not an HMS or EHR replacement.
Production status: No production deployment or runtime activation is authorized by this document.

## 1. Purpose

This map connects the twelve selected architecture approaches into one implementation path. It distinguishes foundations already present in the branch from design-only boundaries and future work. A foundation module is not considered production-ready merely because its unit tests pass.

## 2. Architecture inventory and maturity

| # | Architecture | Current artifact / state | Maturity | Depends on |
|---|---|---|---|---|
| 1 | Control Plane | `js/core/control-plane.js`, tests and foundation note | Pure client-side foundation; not authorization | Trusted server-derived tenant identity; backend policy enforcement |
| 2 | Composable Architecture | Existing page/feature separation and modularization work | Partial structural implementation | Clean boundaries, stable contracts, regression coverage |
| 3 | Clean Architecture | Existing core/data/features separation and compatibility facades | Partial structural implementation | Dependency direction rules, adapter contracts, migration plan |
| 4 | Plugin-Based Architecture | `js/core/plugin-registry.js`, tests and foundation note | Trusted metadata registry only | Clean/composable contracts; review and signing before any executable extension |
| 5 | Multi-Tenant SaaS | `js/core/tenant-scope.js`, tests and scope note | Client-side consistency guard only | Authenticated tenant context; Supabase RLS and backend authorization |
| 6 | Cell-Based Architecture | No live cell routing or isolation | Design target | Tenant isolation evidence, operational ownership, per-cell backup/restore and observability |
| 7 | Event-Driven Architecture | `js/core/event-bus.js`, tests and foundation note | In-process, synchronous, memory-only event bus | Stable event contracts; durable backend transport for cross-process workflows |
| 8 | Durable Workflows | `architecture/DURABLE-WORKFLOW-BOUNDARY.md` | Design-only | Server-persisted state, idempotency, atomic outbox, audit and recovery |
| 9 | Policy-as-Code | `js/core/policy-catalog.js`, tests and foundation note | Declarative UI metadata only | Canonical server-side policy definitions; RLS and trusted backend checks |
| 10 | FHIR-Native Interoperability | `architecture/FHIR-R4-INTEROPERABILITY-BOUNDARY.md` | FHIR R4 mapping boundary only | Hospital-approved use cases, profiles, consent, terminology and security review |
| 11 | AI-Native Assistance | `architecture/AI-NATIVE-ASSISTANCE-BOUNDARY.md` | Guardrail/design only; no model or PHI integration | Approved knowledge sources, server-side authorization, privacy review, human review |
| 12 | Autonomic / Self-Healing | `js/core/circuit-breaker.js`, tests and resilience note | Deterministic circuit-breaker utility only | Explicit service-adapter integration, telemetry, safe fallbacks and idempotency |

## 3. Dependency and implementation sequence

### Phase A — Stabilize the foundation (current isolated branch)
1. Keep the existing eight-role allowlist and page workflows unchanged.
2. Maintain clear dependency direction: pages/features -> application services -> data adapters -> Supabase; core utilities must not import page code.
3. Keep control-plane, tenant-scope and policy-catalog modules as presentation/consistency aids only.
4. Keep plugin registration limited to reviewed code already shipped with the application.
5. Keep the event bus local and non-clinical; do not send patient data, staff documents, credentials or tokens through it.
6. Run source validation, syntax checks and deterministic unit tests on every change.

### Phase B — Prove tenant and role security before feature activation
1. Establish server-derived tenant identity and verify that no browser-provided hospital ID can widen access.
2. Review every table, view, RPC, Edge Function and Storage policy for cross-hospital isolation.
3. Resolve the Super Admin aggregate-only mismatch through a separately reviewed remediation. The live policy audit found individual-row access paths; the draft SQL is not approved for production.
4. Test all eight approved roles across at least two hospitals, including negative tests for cross-tenant reads and writes.
5. Do not treat client-side guards, feature flags, hidden navigation or policy metadata as access control.

### Phase C — Durable operations
1. Select one low-risk administrative workflow as a pilot; do not begin with clinical handover.
2. Implement server-owned workflow state, validated transitions, idempotency keys and an atomic outbox.
3. Add bounded retries, deduplication, dead-letter/recovery visibility and append-only audit metadata.
4. Prove duplicate submission and retry behavior before connecting email/invitation side effects.
5. Preserve the current HR onboarding, document verification, nursing-role request and approval ownership rules.

### Phase D — Integration and resilience
1. Define versioned internal contracts before connecting plugins or external adapters.
2. Introduce circuit breakers only around explicitly selected, non-clinical service adapters with observable fallback states.
3. Never auto-retry non-idempotent clinical writes, approvals, invitations or handover submissions without backend idempotency and workflow-specific tests.
4. Introduce FHIR R4 (4.0.1) mappings only for hospital-approved exchange scenarios. Patient and Encounter remain reference-oriented by default; NurSync does not become the patient master.
5. Treat cell-based deployment as a later operational topology decision, not a browser-side tenant switch.

### Phase E — Carefully governed assistance
1. Begin with navigation help and non-clinical explanations using approved content only.
2. Enforce tenant, role and purpose checks on the server before retrieval.
3. Require human review for generated administrative drafts.
4. Prohibit diagnosis, triage, medication/treatment recommendations and autonomous operational approvals.
5. Do not send PHI or sensitive staff documents to an external model by default.

## 4. Cross-architecture dependency graph

```text
Clean + Composable boundaries
          |
          +----> Control Plane ----> Tenant context (server-derived)
          |                              |
          |                              +----> Tenant scope guard (UI consistency only)
          |
          +----> Policy catalog (UI metadata only)
          |
          +----> Plugin registry (reviewed bundled code only)
          |
          +----> Event contracts
                       |
                       +----> Durable backend workflows + outbox
                                      |
                                      +----> Resilient service adapters
                                      |
                                      +----> FHIR R4 adapters (approved exchanges)

Tenant isolation + role/RLS proof is a mandatory security gate for every phase.
Cell topology and AI retrieval depend on proven isolation, observability and governance.
```

## 5. Protected product and authorization rules

- Approved roles remain exactly: `super_admin`, `hospital_admin`, `hr_manager`, `nursing_superintendent`, `deputy_superintendent`, `nursing_supervisor`, `ward_incharge`, `staff_nurse`. `quality_manager` is not an application role.
- Super Admin remains read-only and aggregate-only for hospital operational data. No individual patient, staff, attendance, document, audit, employment-history, roster, admission or ward-assignment records; no operational writes or approvals.
- Hospital Admin invites Nursing Superintendent.
- Nursing Superintendent requests Nursing Supervisor; Hospital Admin reviews that request.
- Nursing Superintendent manages Deputy Superintendent and Ward Incharge directly.
- HR employee onboarding and document verification remain separate from nursing-role request workflows.
- Nursing handover remains nursing staff handover only.
- No role menu or hidden UI element is an authorization boundary; server-side authorization and RLS decide access.

## 6. Mandatory release gates

A phase cannot be called complete until all applicable gates pass:

- [ ] Existing page structure, navigation and logout behavior pass authenticated browser tests.
- [ ] Eight-role regression matrix passes without changing role ownership or access scope.
- [ ] Two-hospital positive and negative tenant-isolation tests pass.
- [ ] Super Admin aggregate-only tests prove individual-row access is denied across database and Storage.
- [ ] Database grants, RLS, RPCs, Edge Functions and Storage policies are reviewed together.
- [ ] Duplicate commands, retries, partial failures and recovery paths are tested for durable workflows.
- [ ] FHIR payloads are validated against the agreed R4 profiles and contain only approved data.
- [ ] AI retrieval is tested for tenant leakage, prompt injection, sensitive-data exposure and unsafe clinical advice.
- [ ] Performance and failure-mode tests include slow network, unavailable dependencies and safe fallback.
- [ ] CI passes on the exact candidate commit and browser regression is complete before merge/deploy.

## 7. Explicitly out of scope for this foundation pass

- No production database/RLS/Storage/Edge Function changes.
- No live plugin marketplace, remote code loader or dynamic executable extension.
- No durable queue or cross-service event delivery from the browser.
- No FHIR endpoint, patient-data exchange or external EHR connection.
- No AI model, RAG pipeline or PHI transfer.
- No automated retry of clinical writes or workflow approvals.
- No cell provisioning, tenant migration or production topology change.
- No merge to the production branch and no GitHub Pages deployment.

## 8. Current known release blocker

The live Supabase policy audit identified Super Admin access to individual operational rows through manager/clinical-leader helpers and explicit table/Storage policies. The remediation plan and draft SQL are design artifacts only. This must be corrected and verified in a staging environment with authenticated role and two-hospital negative tests before any release that claims the aggregate-only rule is enforced.

A staging project/branch may incur cost and must not be created without a quote and explicit cost approval. The current project has no confirmed staging environment.

## 9. Definition of done for the architecture foundation

The foundation pass is complete when all twelve areas have a single documented dependency path, implemented foundations are covered by CI, design-only capabilities are clearly marked as inactive, the protected role/workflow rules are captured, and every production-enabling change has a separately testable security and regression gate. Passing unit tests alone does not authorize production activation.
