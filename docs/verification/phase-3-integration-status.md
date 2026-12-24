# Phase 3 Integration Status

Branch: `architecture/nursync-phase-3-integration`

## Integrated on the current application branch

- Carried the Phase 1/2 architecture contracts onto a branch based on the latest `main`, without merging the Phase 2 branch wholesale (its diff removes current application pages and styles).
- Added the twelve-module manifest, dependency validation, tenant lifecycle and invitation domain contracts, typed ports, event/runtime primitives, security helpers, workflow contracts, documentation, and their tests.
- Wired the validated module catalog into the existing `createNurSyncRuntime()` composition root. This is metadata/contract integration; tenant persistence adapters and production workflows are not falsely marked as live.
- Extended source validation and import-graph checks to include `assets/js` and `assets/css`.
- Extended CI to parse modular architecture JavaScript and run the Phase 2 architecture verifier/tests on `architecture/**` branches.

## Current live Supabase read-only audit (2026-12-24)

Project: `nms-hospital-management` (`ap-south-1`).

- Public tables: 31; RLS enabled: 31; RLS disabled: 0.
- Two tables have no client RLS policies: `notification_outbox` and `staff_id_reservations`. Current grants show these are not exposed to `anon`/authenticated clients; notification outbox is server-side.
- Forty public SECURITY DEFINER functions exist; 23 are executable by `authenticated`; none of the audited SECURITY DEFINER functions is executable by `anon`; all have a fixed `search_path`. Each authenticated callable function still requires a caller/role/tenant contract review and real JWT tests before release.
- Anonymous table grants remain on nursing structure, nursing staff ward assignments, staff document types/documents and employment-history tables. RLS still applies, but grants are broader than the intended authenticated-only app model and should be revoked only after isolated compatibility tests.
- The active database role constraint and application allowlist contain eight roles, including `assistant_nursing_superintendent`; the Phase 2 invitation design separately names `nursing_supervisor`. This mapping is unresolved and must not be silently provisioned as a database role.
- One live hospital is present, so cross-hospital isolation cannot be demonstrated against the current production dataset.

## Release gates not proven

- No isolated Supabase test project or two-hospital test dataset was available during this pass.
- SQL connector sessions run as the database owner and have no authenticated `auth.uid()`; they cannot prove real JWT RLS behavior.
- Authenticated role matrix, two-hospital REST/Storage/RPC isolation, browser/device E2E, Edge Function end-to-end, and deployment regression remain NOT RUN.
- No production migration, grant, policy, function, secret, user, or data was changed. No frontend deployment or merge to `main` was performed.

## Decision

**Production release remains BLOCKED.** Do not merge or deploy until the 20 verification gates have real evidence, role mapping is resolved, and all tenant/RLS tests pass on an isolated environment. This branch is a safe integration candidate, not a production approval.
