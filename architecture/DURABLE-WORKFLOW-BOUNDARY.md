# Durable Workflow Architecture Boundary

## Purpose
Define safe backend handling for long-running workflows such as employee onboarding, document verification, nursing-role requests, invitation acceptance and nursing handover.

## Code foundation
`js/application/workflows/workflow-contract.js` validates workflow identity, tenant/actor context fields and allowed state transitions for onboarding, supervisor requests and nursing handover. Commands require a caller-supplied idempotency key. This is a command contract only: it does not persist state or provide idempotency storage.

Existing trusted Edge Functions and domain tables continue to own current invitation, onboarding, request and handover persistence. The in-process Event Bus is not durable.

## Required properties before a general engine
- Server-generated workflow IDs and server-persisted idempotency keys.
- Server-side allowed transitions using authenticated actor, tenant, role and current state.
- Atomic state/outbox commit and deduplicated dispatch.
- Append-only audit history without unnecessary clinical data.
- Bounded retries, dead-letter handling and operator-visible recovery.
- Authorization re-check at execution time.

No workflow database, RLS policy, Edge Function or production workflow behavior is changed by the foundation. A general engine requires a reviewed schema, staging, idempotency and retry tests, and eight-role regression.
