# NurSync architecture foundation — Phase 1

## Purpose
Create stable module boundaries before moving existing page code. This phase is deliberately additive: existing pages continue to use their current imports until each migration has been verified.

## Current compatibility entry points
- `js/core/auth.js` re-exports the existing authentication functions from `js/auth.js`.
- `js/core/supabase.js` re-exports the existing client from `js/supabase.js`.
- Existing page imports remain valid and unchanged in this phase.

## Non-goals / protected behaviour
- No database schema, data, Supabase policies, RLS, Edge Function authorization, role permissions, role menus, invitation rules, approval workflows, or account lifecycle changes.
- No changes to the live `main` branch or GitHub Pages deployment.
- No reactivation of the legacy `hr-create-staff` function.
- No FHIR resources or external interoperability endpoints are introduced in Phase 1.

## Migration sequence
1. Establish core entry points while preserving the existing implementations.
2. Inventory imports and shared layout dependencies before moving consumers.
3. Migrate one low-risk page at a time; compare rendered behaviour and role access against the current page.
4. Only after page-level checks, consider decomposing the dashboard and handover modules into smaller feature modules.
5. Keep authorization enforcement server-side; UI menu visibility is not an authorization boundary.

## Verification gates
- Confirm existing pages still resolve their original imports.
- Confirm the new facade modules resolve without circular imports.
- Exercise sign-in, session restore, sign-out, and profile loading in a test session before any consumer migration.
- Check role-specific navigation and key workflows before merging.
- Do not merge or deploy this branch until the review and verification gates pass.

## Next planned work
Perform a dependency/import audit for `auth.js`, `supabase.js`, shared sidebar modules, and page entry points. Record exact consumers and identify the safest first page migration. No permission or policy change is implied by this plan.
