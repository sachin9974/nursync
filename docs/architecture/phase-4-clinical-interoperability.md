# Phase 4 — Clinical Interoperability Architecture

**Status:** Architecture/workflow design in progress  
**Base:** Phase 3 integration branch  
**FHIR version:** R4 (4.0.1)  
**Product boundary:** NurSync is a Nursing Management System (NMS), not an HMS.

## 1. Goal

Provide a secure, tenant-isolated interoperability layer between a hospital's existing HMS/EHR and NurSync. The hospital's designated clinical system remains the source of truth for patient registration and admission lifecycle. NurSync consumes the minimum patient/encounter context needed for nursing operations and may publish approved nursing-team assignment changes back to the connected system.

## 2. Non-goals and system boundaries

NurSync will not become the source of truth for:
- Hospital registration, billing, insurance, or finance.
- Medical diagnosis, prescriptions, medication orders, laboratory orders/results, radiology, or physician clinical notes.
- HR employee master records or non-nursing HR handover.

Patient admission, transfer, discharge, demographic corrections and encounter status originate in the hospital's HMS/EHR. NurSync must not silently create or alter these master records. No clinical write-back is enabled by default.

## 3. Logical architecture

```mermaid
flowchart LR
  HMS[Hospital HMS / EHR]
  GW[Hospital Integration Gateway]
  AUTH[Server-side Auth + Tenant Guard]
  FHIR[FHIR R4 Adapter]
  MAP[Versioned Mapping + Validation]
  IN[Inbound Inbox]
  CORE[NurSync Nursing Core]
  OUT[Transactional Outbox]
  BUS[Versioned Domain Event Bus]
  AUDIT[Immutable Integration Audit]
  HMS --> GW --> AUTH --> FHIR --> MAP --> IN --> CORE
  CORE --> OUT --> BUS --> GW --> HMS
  AUTH --> AUDIT
  FHIR --> AUDIT
  IN --> AUDIT
  OUT --> AUDIT
```

All external calls terminate at a server-side integration boundary. Browser code never receives system-to-system credentials. The authenticated hospital identity and tenant are resolved from trusted server-side claims/configuration, never from request-supplied hospital IDs.

## 4. FHIR R4 resource scope

| FHIR resource | Direction | Purpose | Authority |
|---|---|---|---|
| Patient | HMS/EHR → NMS | Minimum patient identity and demographic context | HMS/EHR |
| Encounter | HMS/EHR → NMS | Admission/visit status, class, period and subject | HMS/EHR |
| Organization | HMS/EHR → NMS | Hospital/facility identity reference | HMS/EHR |
| Location | HMS/EHR → NMS | Building, floor, ward, room and bed references | HMS/EHR |
| Practitioner | Approved directory sync only | External practitioner identity reference | Hospital directory |
| PractitionerRole | Approved directory sync only | Practitioner role/specialty reference | Hospital directory |
| CareTeam | NMS → HMS/EHR, opt-in | Approved nursing team/participant assignment | NMS for its own nursing assignment only |
| Task | Optional, later approval | A nursing workflow task/acknowledgement reference only; not clinical notes | NMS for its nursing workflow |

The first implementation slice is read-only inbound Patient, Encounter and Location. Organization is the facility anchor. Practitioner, PractitionerRole, CareTeam and Task remain separately gated until a hospital-specific use case and profile are approved.

## 5. Canonical mapping rules

- Preserve source system, source resource type, source resource ID, source version/lastUpdated and tenant mapping.
- Store a stable external identifier mapping; do not use patient name, phone or date of birth as a matching key.
- Resolve patient by an agreed hospital-scoped identifier system and value.
- Encounter must resolve to exactly one patient within the same hospital tenant.
- Location hierarchy maps only to configured hospital structure; do not invent missing wards/beds.
- Unknown codes are retained as source-coded values and surfaced for mapping review; never silently translate to a clinically different code.
- Time values preserve timezone/offset and source precision.
- Missing, malformed or conflicting references go to a quarantined validation state, not the active nursing census.
- FHIR R4 JSON is validated against R4 StructureDefinitions and the hospital-approved implementation profile before persistence.

## 6. Event-driven integration contract

Domain event envelope:
- `eventId` — globally unique immutable event identifier.
- `eventType` and `schemaVersion` — explicit versioned contract.
- `tenantId` — derived server-side, not trusted from the payload.
- `aggregateType`, `aggregateId`, `aggregateVersion`.
- `occurredAt`, `receivedAt`, `correlationId`, `causationId`.
- `actorRef` and `sourceSystem`.
- `payloadRef` — reference to protected persisted data; no unnecessary PHI in the event bus.

Initial inbound event types:
- `external.patient.created`
- `external.patient.updated`
- `external.encounter.admitted`
- `external.encounter.transferred`
- `external.encounter.discharged`
- `external.location.updated`

NurSync nursing-domain events:
- `nursing.assignment.created`
- `nursing.assignment.changed`
- `nursing.assignment.closed`
- `nursing.handover.acknowledged`

An event is not itself authorization to mutate a patient record. Every handler rechecks tenant, source, event version, resource mapping and allowed transition.

## 7. Reliability and consistency

- Persist inbound event/resource receipt to an inbox before acknowledging receipt.
- Persist outbound events to a transactional outbox in the same transaction as the nursing-domain change.
- Enforce unique idempotency keys and event IDs; duplicate delivery must not duplicate admissions, assignments or acknowledgements.
- Process in aggregate-version order where order matters.
- Retry transient failures with bounded exponential backoff and jitter.
- Route exhausted or invalid messages to a dead-letter/quarantine queue with a reason and safe replay controls.
- Replay requires idempotency and a new audit entry; it must not bypass validation or authorization.
- Use reconciliation jobs to detect missed/late updates; reconciliation is read/compare only until a repair is explicitly authorized.

## 8. Tenant and role permissions

| Role | Integration settings | Patient context | Nursing assignment | Integration audit |
|---|---|---|---|---|
| Super Admin | No | No patient-level access; aggregate counts only | No | Aggregate health only |
| Hospital Admin | Configure/authorize hospital connection | No routine clinical browsing by virtue of this role | No clinical assignment authority by default | Hospital-level metadata |
| HR Manager | No | No | No | No |
| Nursing Superintendent | No credentials/configuration; approved operational view only | Hospital nursing scope already granted | Existing NS scope | Operational status, no secrets |
| Deputy Superintendent | No credentials/configuration | Delegated nursing scope | Delegated scope | Operational status |
| Nursing Supervisor | No credentials/configuration | Assigned unit scope | Assigned unit scope | Operational status |
| Ward Incharge | No credentials/configuration | Assigned ward scope | Assigned ward scope | No connection secrets |
| Staff Nurse | No credentials/configuration | Assigned patient/ward scope only | Own permitted assignment actions | No integration audit |

The UI display label Nursing Supervisor maps to the existing database role `assistant_nursing_superintendent`; do not add a ninth role. Existing role boundaries remain authoritative.

## 9. Security and privacy

- One account remains linked to exactly one hospital; no hospital switching.
- Enforce hospital isolation in server services, database policies and external identifier mappings.
- Use TLS for transport and managed server-side secrets for system-to-system OAuth2 credentials.
- Prefer least-privilege scopes and short-lived tokens; rotate credentials and support revocation.
- Encrypt protected payloads at rest; redact patient identifiers, tokens and payload bodies from application logs.
- Audit access, mapping changes, connection changes, import/export, validation failures and replay attempts.
- No Super Admin patient-level FHIR search, resource read, export or direct identifier access.
- Do not expose FHIR endpoints or credentials directly to browser clients.

## 10. Delivery slices

1. Contract and profile design: Patient, Encounter, Organization, Location.
2. Read-only inbound adapter with synthetic fixtures and schema validation.
3. Inbox, idempotency, reconciliation and audit.
4. Tenant/role security and two-hospital isolation tests.
5. Optional outbound CareTeam/Task only after explicit hospital approval.
6. Hospital sandbox certification and operational runbook.

## 11. Release gates

No production integration is enabled until all are true:
- Hospital-specific FHIR endpoint, identifier systems, profiles and auth method are documented and approved.
- Synthetic two-hospital tests prove tenant isolation.
- Patient/Encounter/Location mapping tests cover create, update, transfer, discharge, duplicate and conflict cases.
- Event replay, ordering, retry, quarantine and reconciliation tests pass.
- Role allow/deny matrix passes, including HR Manager and Super Admin denial.
- Audit redaction, credential rotation and emergency disable are verified.
- Hospital owner signs off on a sandbox interoperability test.
- No production patient data is used in automated tests.

## 12. Explicitly not implemented by this design document

This document does not create a live FHIR endpoint, connect to a hospital EHR, change Supabase schema/policies, import patient records, or deploy anything. Those steps require separate implementation and release gates.
