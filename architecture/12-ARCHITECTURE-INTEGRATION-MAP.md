# NurSync 12-Architecture Integration Map

Status: Runtime composition integration in progress — isolated branch only
Product boundary: NurSync is a Nursing Management System (NMS), not an HMS or EHR replacement.
Production status: No production deployment or runtime activation is authorized by this document.

## 1. The twelve architectures

| # | Architecture | Current implementation seam | Current status |
|---|---|---|---|
| 1 | Control Plane | `js/core/control-plane.js`, composed by `js/application/runtime.js` | Runtime-composed; client coordination only, not authorization |
| 2 | Composable Architecture | `js/features/**`, role-specific dynamic imports | Partial; more page workflows need decomposition |
| 3 | Clean Architecture | `js/core/**`, `js/application/**`, `js/data/**`, compatibility facades | Partial; data access still exists in page/features |
| 4 | Plugin-Based Architecture | `js/core/plugin-registry.js`, composed by runtime | Metadata registry only; no remote code or executable marketplace |
| 5 | Multi-Tenant SaaS | Control Plane tenant context + `js/core/tenant-scope.js` | Client consistency only; RLS/backend remain authoritative |
| 6 | Cell-Based Architecture | Future deployment boundary | Inactive; no cell routing/provisioning |
| 7 | Event-Driven Architecture | `js/core/event-bus.js`, composed by runtime | In-process UI events only; no PHI or durable delivery |
| 8 | Durable Workflow Architecture | Existing Supabase workflow/Edge Function seams | Partial domain workflows; no general persisted workflow engine/outbox |
| 9 | Policy-as-Code | `js/core/policy-catalog.js`, composed by runtime | UI metadata only; database and server policies remain authoritative |
| 10 | FHIR-Native Interoperability | FHIR R4 adapter boundary | Inactive; no endpoint or patient-data exchange |
| 11 | AI-Native Assistance | Approved-content assistance boundary | Inactive; no model, retrieval, or PHI integration |
| 12 | Autonomic / Self-Healing | `js/core/circuit-breaker.js`, composed by runtime | Factory for explicitly allowlisted non-clinical read adapters; no automatic retries |

## 2. Dependency sequence

1. Verified authentication and stable core facades.
2. Composition root and application service contracts.
3. Feature-by-feature migration from page-owned Supabase queries to tenant-aware data adapters and application use cases.
4. Database/RLS/RPC/Storage/Edge Function authorization proof for all eight roles across two hospitals.
5. Durable workflow/outbox for selected administrative processes, only after schema and idempotency design.
6. Hospital-approved FHIR R4 profiles and adapters.
7. Governed AI assistance limited to approved non-clinical use cases.
8. Cell topology only after operational isolation, backup/restore, observability, and cost ownership are proven.

## 3. Protected product and authorization rules

- Approved roles remain exactly: `super_admin`, `hospital_admin`, `hr_manager`, `nursing_superintendent`, `deputy_superintendent`, `nursing_supervisor`, `ward_incharge`, `staff_nurse`. `quality_manager` is not an application role.
- Super Admin remains read-only and aggregate-only for hospital operational data. No individual patient, staff, attendance, document, audit, employment-history, roster, admission or ward-assignment records; no operational writes or approvals.
- Hospital Admin invites Nursing Superintendent.
- Nursing Superintendent requests Nursing Supervisor; Hospital Admin reviews that request.
- Nursing Superintendent directly manages Deputy Superintendent and Ward Incharge.
- HR employee onboarding and document verification remain separate HR workflows.
- Nursing handover remains nursing staff handover only.
- UI policies, feature flags, tenant guards, and hidden navigation never replace server-side authorization.

## 4. Activation gates

- [ ] All page workflows migrated behind application use cases/data adapters without changing business rules.
- [ ] Eight-role browser regression and session/logout checks.
- [ ] Two-hospital positive and negative tenant-isolation tests.
- [ ] Super Admin aggregate-only denial tests across tables, RPCs, and Storage.
- [ ] Durable workflow duplicate/retry/recovery tests.
- [ ] FHIR R4 conformance and hospital approval for each exchange profile.
- [ ] AI privacy, tenant leakage, prompt-injection, and human-review tests.
- [ ] Cell backup/restore, isolation, observability, failover, and cost plan.
- [ ] Performance tests on cold load, repeat navigation, and degraded network.

## 5. Current known release blockers

The live Supabase policy audit identified Super Admin access to individual operational rows through manager/clinical-leader helpers and explicit table/Storage policies. The remediation draft is not approved for production. A staging environment and authenticated role/two-hospital tests are required before applying the policy remediation.

A staging project/branch may incur cost and must not be created without a quote and explicit cost approval. No live database policy changes, production branch merges, or GitHub Pages deployment are part of this migration pass.
