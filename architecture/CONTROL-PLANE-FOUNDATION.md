# Control-plane configuration foundation

## Delivered

- Added an injected tenant-context resolver and tenant-scoped feature-flag resolver.
- Tenant context requires a non-empty tenant ID and active status.
- Returned context is minimized and immutable; unrelated provider fields are not exposed.
- Feature flags are resolved per tenant and default to disabled when the flag document is missing.
- Added unit tests for provider validation, inactive/missing tenants, tenant scoping, immutable context, and fail-closed flags.

## Security boundary

This client-side control-plane adapter is not tenant isolation or authorization. The tenant resolver must be backed by authenticated server-derived identity; never accept tenant IDs from URL parameters, local storage, or user-editable form values as authority. Supabase RLS and backend authorization remain mandatory for every data operation. Feature flags only control presentation/availability and must never grant data access or privileged actions.

No production database, RLS, authentication, or Edge Function behavior is changed by this foundation.
