# Phase 4 Workflow — Local Event Lifecycle and Delivery Guarantees

## Local event lifecycle

The local application service and database are the authority. Events are persisted on the hospital server and delivered to authorized consumers on the same installation. Internet connectivity is not part of the delivery path.

```mermaid
sequenceDiagram
  participant Client as Ward client
  participant App as Local NurSync service
  participant Auth as Local auth + tenant guard
  participant DB as Local database
  participant Audit as Local audit / event store
  participant Other as Other ward clients
  Client->>App: Nursing action + idempotency key
  App->>Auth: Authenticate and authorize
  Auth-->>App: One-hospital scoped permission
  App->>DB: Begin transaction + check record version
  DB-->>App: Valid / conflict
  App->>DB: Commit nursing change
  App->>Audit: Persist immutable event and audit record
  App-->>Client: Success only after durable commit
  Audit-->>Other: Notify authorized local subscribers
  Other->>App: Read latest authorized state
```

## Event envelope

Each event contains:
- `eventId` — unique immutable identifier.
- `eventType` and `schemaVersion` — explicit versioned contract.
- `tenantId` — derived by trusted local server configuration.
- `aggregateType`, `aggregateId`, `aggregateVersion`.
- `occurredAt`, `recordedAt`, `correlationId`, `causationId`.
- `actorRef` and `source` — authenticated local user or trusted local service.
- `payloadRef` — protected local reference where payload storage is required.

Do not put patient names, phone numbers, dates of birth, clinical narratives, passwords, tokens or full uploaded documents in event metadata, logs or notification payloads.

## Local delivery guarantees

- A successful nursing action means the local database transaction has committed durably.
- Event/audit persistence is transactionally coupled to the nursing-domain change.
- At-least-once internal delivery is acceptable; idempotent consumers prevent duplicate effects.
- Uniqueness constraints prevent duplicate event IDs and repeated idempotency keys.
- Aggregate version checks prevent stale updates and out-of-order state regression.
- Concurrent edits return a conflict; they must not silently overwrite newer data.
- Retry transient local processing failures with bounded backoff.
- Invalid or permanently failed events are quarantined locally with a reason code and authorized replay controls.
- Replay creates a new audit entry and runs full authorization/validation again.
- Database recovery after restart must preserve committed events and changes.

## Initial internal event catalogue

| Event | Producer | Consumer effect |
|---|---|---|
| nursing.census.created | Nursing census service | Refresh authorized census views |
| nursing.census.updated | Nursing census service | Refresh patient context projection |
| nursing.census.transferred | Nursing census service | Refresh ward/bed assignment views |
| nursing.census.discharged | Nursing census service | Close active nursing census projection |
| nursing.assignment.created | Roster service | Refresh authorized roster views |
| nursing.assignment.changed | Roster service | Refresh authorized assignment views |
| nursing.attendance.checked_in | Attendance service | Refresh attendance views |
| nursing.attendance.checked_out | Attendance service | Refresh attendance views |
| nursing.handover.created | Handover service | Make handover visible to permitted recipients |
| nursing.handover.acknowledged | Handover service | Record immutable acknowledgement |

Optional future adapter events (including FHIR R4 inbound events) are separate from the local event catalogue and must never block these local workflows.

## Operational controls

- Local service health, database health, disk capacity, backup age and clock drift are visible to authorized hospital IT/admin users without exposing PHI.
- Per-hospital maintenance mode is controlled locally by authorized hospital administration.
- Emergency disable stops unsafe writes without deleting queued events or audit history.
- Event replay is scoped to one hospital, one event and one documented reason.
- No cloud queue, cloud event bus or external webhook is required for core nursing event delivery.
