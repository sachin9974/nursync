# Architecture Runtime Integration Audit

Date: 2026-12-22
Branch: `architecture/nursync-modular-foundation`

## Runtime integration slice added

The application composition root now exists at `js/application/runtime.js` and is initialized by the authenticated dashboard shell only after `getProfile(session)` succeeds.

- Stable core facades are adopted by the root app and dashboard entry points; the existing Supabase client instance and auth persistence configuration remain unchanged.
- The composition root creates the Control Plane, metadata-only Plugin Registry, in-process Event Bus, non-authoritative Policy Catalog, and deterministic Circuit Breaker factory.
- Tenant context is derived from the already-verified authenticated profile. Super Admin is explicitly excluded from hospital tenant context.
- The initial policy catalog contains only a dashboard visibility hint. It is not authorization and cannot replace RLS or Edge Function checks.
- The only registered breaker names are non-clinical read adapters. No clinical write, approval, invitation, or handover action is retried.
- Runtime capability flags explicitly keep cell routing, durable workflows, FHIR exchange, and AI assistance inactive.

## Still not an active production capability

Cell provisioning/routing, durable workflow persistence/outbox, FHIR R4 exchange, and AI retrieval remain inactive. Enabling them requires hospital-approved operational design, server-side authorization, privacy review, migration and authenticated integration tests. The composition root does not pretend otherwise.

## Existing architecture migration remains in progress

The dashboard and handover feature modules are partially decomposed. Other page-level workflows still call the existing Supabase client directly and must be moved behind application services in separately tested vertical slices. The current runtime composition root is a safe integration seam, not proof that every feature has completed migration.

## Release blockers

- Super Admin aggregate-only RLS remediation is still a draft and has not been applied to live Supabase.
- No authenticated eight-role / two-hospital negative-access matrix has been run.
- No browser-based role, navigation, session, or logout regression has been run against this branch.
- No FHIR, AI, durable workflow, or cell infrastructure is enabled.
- Production branch and GitHub Pages remain unchanged.
