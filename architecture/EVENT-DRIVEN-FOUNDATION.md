# Event-driven foundation — Phase 2

## Delivered on the isolated architecture branch

- Added `js/core/event-bus.js`, a small in-process event bus with namespaced events.
- Supports subscribe, one-time subscribe, unsubscribe, emit, and clear operations.
- Emission uses a listener snapshot and safely handles listener removal during dispatch.
- One failing listener does not prevent later listeners from running; failures are reported as an AggregateError after dispatch.
- Added Node built-in tests for subscription lifecycle, recursive one-time events, listener mutation, error isolation, clearing, and argument validation.

## Safety and scope boundaries

- This is an in-process, synchronous, memory-only event bus.
- It is not a durable queue, cross-tab transport, server-side event bus, or clinical data exchange mechanism.
- Do not publish patient-identifiable data, credentials, access tokens, or document contents through general UI events.
- Event names should be namespaced, such as `staff.profile.updated` or `attendance.checked-in`.
- Durable approvals, audit trails, notifications, and clinical handover must continue using their existing authorized backend workflows until separately designed and tested.

## Integration policy

The bus is introduced as an opt-in core capability. Existing pages and workflows are not migrated automatically. Feature modules should adopt it only when a concrete dependency can be removed and role/security behavior can be regression-tested.
