# Multi-Tenant Scope Guard Foundation

## What this adds

- A small, pure consistency guard for comparing an authenticated tenant context
  with a resource's tenant identifier.
- Missing, malformed, inactive, and mismatched tenant identities fail closed.
- Automated tests cover same-tenant access and cross-tenant mismatch rejection.

## Security boundary

This module is **not authorization**. It does not authenticate users, decide
roles, query data, or grant access. A browser-side check can be bypassed.
Supabase Row Level Security and trusted backend authorization remain the
authoritative enforcement points for every read and write.

The context supplied to this guard must come from the trusted authenticated
tenant-context adapter. Never derive it from a URL parameter, localStorage,
form field, or caller-supplied hospital ID.

## Not included

- No database, RLS, policy, or Edge Function changes.
- No tenant ID supplied by a user is trusted.
- No patient or staff data is read or transferred.
- No production deployment or merge.

## Next required validation

Before this guard is wired into application data flows, verify the backend
tenant derivation and test every role across at least two hospitals. A staging
environment is required before changing production RLS.
