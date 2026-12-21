# Architecture Runtime Integration Audit

Date: 2026-12-21
Branch: `architecture/nursync-modular-foundation`
Scope: Static source inspection only; no browser session or authenticated role tests were performed.

## Executive finding

The branch contains useful, tested architectural building blocks, but most are intentionally not connected to live application execution. This is a safe foundation state, not a completed runtime migration. Do not describe the Control Plane, Policy-as-Code, tenant guard, plugin registry, event bus, circuit breaker, FHIR, AI or durable workflow architecture as active application capabilities.

## Verified source observations

| Area | Observed source state | Assessment |
|---|---|---|
| App bootstrap | `index.html` loads `js/app.js`; `js/app.js` imports legacy `./auth.js` | Existing auth flow retained |
| Dashboard | `dashboard.html` loads `js/dashboard.js`; dashboard imports legacy `./auth.js` and `./supabase.js`, plus feature modules | Feature modularization is active; core facades are not yet the entry points |
| Core auth facade | `js/core/auth.js` re-exports from `../auth.js` | Compatibility facade exists; no observed consumer in inspected entry points |
| Core Supabase facade | `js/core/supabase.js` re-exports from `../supabase.js` | Compatibility facade exists; no observed consumer in inspected entry points |
| Control Plane | Pure injected resolver; no app entry point imports it in inspected source | Not runtime-wired; no trusted tenant provider configured |
| Tenant scope guard | Pure fail-closed comparison utility; no app entry point imports it in inspected source | Not runtime-wired; cannot enforce isolation |
| Policy catalog | Declarative metadata utility; no app entry point imports it in inspected source | Not runtime-wired; not authorization |
| Plugin registry | Trusted metadata registry; no app entry point imports it in inspected source | Not runtime-wired; no remote loader |
| Event bus | In-process synchronous bus; no app entry point imports it in inspected source | Not runtime-wired; no durable events |
| Circuit breaker | Deterministic utility; no app entry point imports it in inspected source | Not runtime-wired; no service fallback behavior |
| Durable workflows | Architecture boundary document only | No persisted workflow engine/outbox added |
| FHIR R4 | Mapping boundary document only | No FHIR endpoint or exchange active |
| AI assistance | Guardrail document only | No model, retrieval, or PHI integration active |
| Cell-based topology | Design target in integration map | No cell routing/provisioning implemented |

## Important interpretation

The static import inspection covered the primary bootstrap, dashboard, HR document verification, nursing profile and staff pages. It is not a repository-wide proof that no other module imports a foundation utility. A complete import graph should be generated from the full branch checkout in CI before any runtime migration.

The Supabase compatibility facade and the original Supabase module must not be consolidated or have session/client initialization behavior changed casually. The original module remains the implementation source today. Do not duplicate client creation.

## Safe next integration sequence

1. **Generate a complete import graph in CI** for all local JavaScript modules and report orphaned modules, cycles, unresolved imports and dynamic imports. Treat architecture utilities as expected orphans until explicitly adopted.
2. **Define application service contracts** for one non-clinical read-only workflow, without changing authorization or database behavior.
3. **Adopt core facades in one low-risk page at a time** only after import graph, browser auth/session tests, and rollback plan are ready. Do not mass-rewrite imports.
4. **Do not wire tenant context or policy metadata to access decisions** until trusted server-derived tenant identity and authoritative RLS/backend checks are proven.
5. **Do not wire event bus to clinical data or durable workflow claims.** Use only non-sensitive UI events until server-side persistence/outbox exists.
6. **Do not add automatic retries to write operations.** Circuit breaker integration must be explicit and restricted to safe adapters.
7. **Keep FHIR, AI and cell-based features design-only** until their governance, privacy, tenant isolation and operational prerequisites are met.

## Regression requirements before any runtime wiring

- Existing login, session refresh, logout and redirect behavior.
- HR Nursing Profile logout and all role menu navigation.
- Eight approved roles with their existing page visibility and permissions.
- Two-hospital negative tests for all protected data paths.
- Super Admin aggregate-only database and Storage denial tests.
- No additional Supabase client instance, auth listener, or token/session store.
- Performance comparison on cold load and repeat navigation.

## Current release blocker

The live Supabase RLS audit found Super Admin access paths to individual operational records. This audit does not change that status. No runtime integration, merge or deployment can be considered release-ready until aggregate-only access is enforced and proven with authenticated role tests in a staging environment.
