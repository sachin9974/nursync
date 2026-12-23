# Plugin registry foundation — Phase 3

## Delivered

- Added a trusted-code plugin metadata registry at `js/core/plugin-registry.js`.
- Supports registration, lookup, listing, enable/disable, and safe unregister operations.
- Validates plugin IDs and semantic versions.
- Enforces declared dependency order and prevents disabling or unregistering dependencies while active dependents exist.
- Returns immutable metadata snapshots.
- Added unit tests covering validation, dependency lifecycle, duplicate registration, immutable snapshots, and lookup behavior.

## Security boundary

This is deliberately not a remote plugin loader. It does not evaluate scripts, use dynamic imports, fetch executable code, grant capabilities, or bypass Supabase RLS. Capability strings are descriptive declarations only; backend authorization remains authoritative.

Only code already reviewed and shipped with the application may be wired into a future plugin adapter. Each plugin must receive narrowly scoped dependencies and be tested against the approved eight roles and hospital isolation rules.

## Not yet implemented

- Admin UI for plugin management.
- Signed plugin manifests or version distribution.
- Runtime sandboxing and permission prompts.
- Server-side feature flags or tenant-specific enablement.
- Plugin marketplace or remote code installation.

These require separate threat modelling and authorization design before implementation.
