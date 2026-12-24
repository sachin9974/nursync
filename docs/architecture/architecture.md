# NurSync 2.0 — Fresh Architecture

## Product boundary
Nursing Management System only. Hospitals own their operational nursing data and configurable hospital policy. No general HMS billing, finance, or non-nursing HR workflow.

## Twelve architecture combinations
1. Control Plane — hospital registry, tenant configuration, global policy metadata.
2. Composable Architecture — independently bounded business modules and contracts.
3. Clean Architecture — domain rules independent of UI and persistence.
4. Plugin-Based Architecture — optional, permission-scoped capabilities.
5. Multi-Tenant SaaS — verified hospital context and strict data isolation.
6. Cell-Based Architecture — bounded workload/failure domains when justified by scale.
7. Event-Driven Architecture — versioned domain events and idempotent consumers.
8. Durable Workflows — long-running state machines, retries, timeouts and audit.
9. Policy-as-Code — versioned, deny-by-default authorization.
10. FHIR-Native Architecture — FHIR R4 interoperability at validated boundaries.
11. AI-Native Architecture — optional assistive features with human control and provenance.
12. Autonomic/Self-Healing — monitoring, bounded recovery and operational diagnostics.

## Five implementation phases
1. Modular foundation: Composable + Clean + Plugin.
2. Hospital isolation: Control Plane + Multi-Tenant.
3. Workflow security: Policy-as-Code + Durable Workflows.
4. Clinical interoperability: Event-Driven + FHIR R4.
5. Advanced resilience: Cell-Based + AI-Native + Autonomic.

A modular monolith is the default. Do not create microservices without measured isolation, scale, or reliability need.

## Trust boundaries
Platform control plane → hospital tenant → verified user membership/session → domain module → persistence adapter → external interoperability adapter.

Tenant identity must come from trusted membership/session data, never an editable browser field. UI hiding is not authorization. Every write must be authorized server-side and audited. Modules communicate through published contracts, not private implementation imports.
