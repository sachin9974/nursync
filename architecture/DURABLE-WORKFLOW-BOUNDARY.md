# Durable Workflow Architecture Boundary

## Purpose
Define the safe backend boundary for long-running NurSync workflows such as employee onboarding, document verification, nursing-role requests, and invitation acceptance.

## Required properties before implementation
- Persist workflow state and transition history in a trusted backend store; browser memory and the in-process event bus are not durable.
- Give each workflow instance a server-generated identifier and each submitted command an idempotency key.
- Enforce allowed transitions on the server using the authenticated actor, tenant, role, and current persisted state.
- Commit state changes and an outbox record atomically; dispatch side effects from the outbox with retry and deduplication.
- Record actor, tenant, timestamp, transition, and outcome in an append-only audit trail without copying unnecessary clinical data.
- Use bounded retries, dead-letter handling, and operator-visible recovery states for failed side effects.
- Re-check current authorization at execution time; a previously issued invitation or queued job is not permanent authorization.

## NurSync workflow boundaries
- Hospital Admin controls Nursing Superintendent invitation lifecycle.
- Nursing Superintendent initiates Nursing Supervisor requests; Hospital Admin reviews them.
- Nursing Superintendent directly manages Deputy Superintendent and Ward Incharge requests/invitations.
- HR employee onboarding and document verification remain separate HR workflows.
- Nursing staff handover remains a nursing-only workflow.

## Safety constraints
No workflow database, RLS policy, Edge Function, invitation, approval, or notification behavior is changed by this document. Do not treat the current in-memory event bus as a durable queue. Implementation requires a reviewed schema, tenant-scoped RLS, idempotency tests, failure/retry tests, and role-by-role regression tests in staging before production rollout.

