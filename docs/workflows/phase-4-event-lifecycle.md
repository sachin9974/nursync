# Phase 4 Workflow — Event Lifecycle and Delivery Guarantees

## Event lifecycle

```mermaid
sequenceDiagram
  participant Source as HMS/EHR
  participant Gateway as Integration Gateway
  participant Inbox as Inbox Store
  participant Worker as FHIR Worker
  participant Core as Nursing Core
  participant Outbox as Transactional Outbox
  participant Bus as Internal Event Bus
  Source->>Gateway: FHIR notification / resource
  Gateway->>Gateway: Authenticate + resolve tenant
  Gateway->>Inbox: Persist receipt + idempotency key
  Gateway-->>Source: Accepted after durable receipt
  Inbox->>Worker: Queue receipt
  Worker->>Worker: Validate, map, check version
  Worker->>Core: Apply tenant-scoped projection update
  Core->>Outbox: Commit domain event in same transaction
  Outbox->>Bus: Publish with eventId
  Bus-->>Worker: Delivery acknowledgement
```

## Event envelope

```json
{
  "eventId": "uuid",
  "eventType": "external.encounter.transferred",
  "schemaVersion": 1,
  "tenantId": "server-derived-hospital-id",
  "aggregateType": "encounter",
  "aggregateId": "internal-encounter-id",
  "aggregateVersion": 7,
  "occurredAt": "2026-12-24T10:00:00Z",
  "receivedAt": "2026-12-24T10:00:02Z",
  "correlationId": "uuid",
  "causationId": "optional-uuid",
  "sourceSystem": "configured-source-key",
  "actorRef": "system-or-authorized-user-reference",
  "payloadRef": "protected-storage-reference"
}
```

The example is a contract illustration only. Event payloads must not contain names, phone numbers, dates of birth, clinical narratives, tokens, or full FHIR resource bodies. `tenantId` is set by trusted server configuration after source authentication and is never accepted as authority from the message.

## Delivery guarantees

- At-least-once delivery; exactly-once effects are achieved through idempotent handlers, not assumed from the transport.
- Inbox uniqueness on source + tenant + event/resource identity + version.
- Outbox write is transactionally coupled to the domain change.
- Aggregate version guards prevent stale updates and out-of-order state regression.
- Retry transient errors with bounded exponential backoff and jitter.
- Permanent validation/security errors are quarantined; do not retry indefinitely.
- Dead-letter replay creates a new audit record and runs the full authorization and validation pipeline.
- Consumer failure must not lose a committed outbox event.
- Reconciliation detects source/target drift and reports it; automatic destructive correction is prohibited.

## Initial internal event catalogue

| Event | Producer | Consumer effect |
|---|---|---|
| external.patient.created | FHIR inbound adapter | Create patient context projection |
| external.patient.updated | FHIR inbound adapter | Update patient context projection |
| external.encounter.admitted | FHIR inbound adapter | Make encounter eligible for nursing census |
| external.encounter.transferred | FHIR inbound adapter | Refresh assigned location |
| external.encounter.discharged | FHIR inbound adapter | Close active census projection |
| external.location.updated | FHIR inbound adapter | Refresh hospital location reference |
| nursing.assignment.created | Nursing Core | Notify authorized roster/census consumers |
| nursing.assignment.changed | Nursing Core | Refresh authorized nursing assignment views |
| nursing.assignment.closed | Nursing Core | Close active assignment projections |
| nursing.handover.acknowledged | Handover Core | Record workflow acknowledgement; no HMS clinical note write-back |

## Operational controls

- Per-hospital pause/resume switch controlled by authorized Hospital Admin.
- Global emergency disable is server-side and does not delete queued events.
- Queue age, retry count, dead-letter count and last successful sync are visible to authorized hospital operators without PHI.
- Payload inspection is restricted to explicitly authorized troubleshooting roles and fully audited.
- Replay is scoped to one hospital, one event and one reason; bulk replay requires separate approval.
