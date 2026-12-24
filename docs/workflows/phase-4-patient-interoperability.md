# Phase 4 Workflow — Patient / Encounter Interoperability

**Initial slice:** Read-only inbound FHIR R4 (4.0.1) Patient, Encounter, Organization and Location.

## Workflow

```mermaid
flowchart TD
  A[Hospital HMS/EHR emits FHIR resource or notification]
  B[Server integration gateway authenticates source]
  C[Resolve configured hospital tenant]
  D[Validate FHIR R4 resource and approved profile]
  E[Resolve source ID and hospital-scoped identifier mapping]
  F{Valid and tenant-consistent?}
  G[Persist inbox receipt and protected payload reference]
  H{Duplicate event/resource version?}
  I[Idempotent no-op + audit]
  J[Map canonical Patient / Encounter / Location]
  K{Mapping conflict or unknown code?}
  L[Quarantine for authorized mapping review]
  M[Update nursing census projection]
  N[Publish internal versioned event]
  O[Audit outcome and acknowledge source]
  A --> B --> C --> D --> E --> F
  F -- No --> L
  F -- Yes --> G --> H
  H -- Yes --> I --> O
  H -- No --> J --> K
  K -- Yes --> L
  K -- No --> M --> N --> O
```

## Input contract

Required:
- FHIR resourceType and R4-compatible JSON.
- Source system identity from the authenticated connection, not from a user payload.
- Stable source resource ID and version/lastUpdated where supplied.
- Hospital-scoped patient identifier system/value for matching.
- Encounter subject reference and status for Encounter resources.
- Location references that resolve inside the same hospital mapping.

Reject or quarantine:
- Resource from an unconfigured source.
- Resource with missing/ambiguous patient identifier.
- Encounter whose Patient reference resolves to another hospital or no patient.
- Patient/Encounter/Location reference crossing tenant boundaries.
- Unsupported FHIR version/profile.
- Invalid status transition or stale aggregate version.
- Unmapped location/code where the mapping is required for safe nursing operations.

## Mapping behavior

- Patient create/update refreshes the nursing-facing patient context only; it does not create a new HMS admission by itself.
- Encounter in-progress/admitted state makes the encounter eligible for the nursing census only after required patient and location references resolve.
- Transfer updates the current location after source version ordering checks.
- Discharge closes the active nursing census projection; it does not delete the patient's historical record or nursing audit trail.
- Patient demographic correction updates the projection while preserving source identifiers and audit history.
- Duplicate delivery is a successful idempotent no-op.
- Conflicting identifiers are quarantined; never merge patient records automatically.

## Role and permission rules

- Hospital Admin may configure/authorize the connection and approve source-system mapping metadata.
- Nursing leadership and ward roles see only the patient/encounter context already allowed by their existing hospital/unit/ward/patient scope.
- Staff Nurse sees assigned patient context only.
- HR Manager receives no patient or encounter access.
- Super Admin remains aggregate-only and cannot query FHIR resources, patient identifiers, or integration payloads.

## Failure and recovery

| Failure | Result | Recovery |
|---|---|---|
| Authentication failure | Reject; no resource write | Connection owner renews credentials |
| Invalid FHIR JSON/profile | Quarantine | Correct source mapping/profile, then controlled replay |
| Unknown identifier system | Quarantine | Hospital mapping admin approves mapping |
| Duplicate event/version | Idempotent no-op | No replay required |
| Out-of-order version | Hold/reconcile | Fetch latest version from source |
| Cross-hospital reference | Reject and security audit | Investigate; never auto-correct tenant |
| Temporary source outage | Retry with bounded backoff | Automatic retry and reconciliation |
| Permanent processing failure | Dead-letter/quarantine | Authorized replay after correction |

## Acceptance criteria

- Patient, Encounter, Organization and Location synthetic fixtures validate as R4.
- Create, update, transfer, discharge, correction, duplicate, stale version and conflicting identifier cases are covered.
- Two-hospital test proves no cross-tenant lookup, import, update or visibility.
- No resource becomes active census before patient and location references validate.
- No test uses real patient information.
