# NurSync architecture foundation — Phase 1

## Purpose
Establish a modular foundation and gradually decompose the existing dashboard without replacing the application or changing hospital workflows.

## Compatibility entry points
- `js/core/auth.js` re-exports the existing authentication functions from `js/auth.js`.
- `js/core/supabase.js` re-exports the existing Supabase client from `js/supabase.js`.
- Existing page imports continue to use the original implementations.

## Work completed on the isolated architecture branch
- Created core authentication and Supabase compatibility facades.
- Recorded dependency and CSS/layout audits.
- Extracted page-specific CSS for Nursing Profile, HR workspace landing page, Document Verification, and Reserved Employee IDs.
- Extracted dashboard feature modules for Super Admin, HR Manager, Nursing Superintendent, Staff Nurse, Ward Incharge assignments, Staff Nurse navigation, HR profile review, NS invitations, Supervisor request review, Hospital Admin account management, and role-gated account form actions.
- Reduced `js/dashboard.js` from approximately 84.7 KB / 2,227 lines to approximately 22.2 KB / 641 lines.
- Kept all work on `architecture/nursync-modular-foundation`; production `main` has not been changed.

## Protected behaviour
- No database schema, data, Supabase policies, RLS, Edge Function authorization, role permissions, role-menu configuration, invitation rules, approval workflows, or account lifecycle rules were intentionally changed.
- No production deployment or database mutation was performed.
- Legacy `hr-create-staff` remains retired.
- No FHIR resources or external interoperability endpoints were introduced.

## Verification completed
- GitHub Actions JavaScript syntax workflow passed on the latest dashboard fixes: all 43 JavaScript files validated successfully (run #6).
- Source-level checks confirm feature imports and initializer calls, extracted inline functions removed, explicit profile/dependency injection, expected hospital filters retained, and balanced module braces.
- Existing table names, edge-function names, request payloads, signed document URL generation, retry invitation action, and role-gated account actions were checked in the extracted source.
- CSS page links, extracted selector presence, and balanced braces were checked earlier.

## Verification still required before merge/deploy
- Browser login, refresh/session restore, and logout checks.
- Role-by-role sidebar and dashboard rendering for all configured roles.
- Staff Nurse dashboard, My Profile, attendance, patient read-only access, and embedded module navigation.
- HR profile queue, document preview, approval/correction flow, and HR overview.
- Super Admin hospital summary and Hospital Admin account actions.
- Hospital Admin NS invitation and retry-email flow.
- Nursing Superintendent Supervisor request and Ward Incharge assignment save/update flow.
- Responsive/mobile navigation and CSS visual regression.
- A non-production test hospital is required for write workflows.

## Next phase
Run the complete browser regression suite against this isolated branch. Fix any regressions before opening/merging a PR. Do not deploy until those gates pass. After dashboard validation, decompose the nursing handover module in small units without changing acknowledgement semantics or clinical data behavior.
