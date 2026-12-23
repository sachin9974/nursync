# Autonomic Resilience Foundation

## Delivered
- Deterministic circuit-breaker state machine with closed, open, and half-open states.
- Configurable failure threshold and cooldown.
- A single half-open probe is admitted at a time.
- Success closes and resets the breaker; a failed probe reopens it.
- Clock injection makes behavior deterministic and testable.

## Safety boundary
This module does not make network requests, retry operations, queue jobs, or inspect clinical data. A caller must explicitly integrate it with a non-clinical service adapter and define safe fallback behavior. Never automatically retry non-idempotent clinical writes, approvals, invitations, or handover submissions without backend idempotency and workflow-specific review.

No existing NurSync page, API, Supabase function, database policy, or clinical workflow is wired to this utility by this change.

