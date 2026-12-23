# Phase 1 — Shared Layout and CSS Dependency Audit

Branch: `architecture/nursync-modular-foundation`

Audit scope: HR employee workspaces, Nursing Profile, Nursing Staff, Dashboard, and their directly linked stylesheets. This is a targeted page/style audit, not a complete repository-wide CSS inventory.

## Findings

### 1. Shared stylesheet dependency

The following pages load `css/nursing_staff.css`:

| Page | Stylesheets |
|---|---|
| `hr-create-employee.html` | `style.css`, `dashboard.css`, `nursing_staff.css` |
| `hr-document-verification.html` | `style.css`, `dashboard.css`, `nursing_staff.css` |
| `hr-nursing-staff-records.html` | `style.css`, `dashboard.css`, `nursing_staff.css` |
| `hr-reserved-employee-ids.html` | `style.css`, `dashboard.css`, `nursing_staff.css` |
| `nursing_profile.html` | `style.css`, `dashboard.css`, `nursing_staff.css` |
| `nursing_staff.html` | `style.css`, `dashboard.css`, `nursing_staff.css` |

The shared stylesheet is approximately 32.8 KB and contains about 260 selector blocks. It includes unrelated sections for summary cards, forms, notifications, employee reservations, document verification, staff tables, HR workspace cards, and Nursing Profile directory/modal styling.

### 2. Selector overlap and cascade risk

- `css/nursing_staff.css` defines `.dashboard-main` even though `css/dashboard.css` owns the dashboard shell. Since `nursing_staff.css` is loaded after `dashboard.css` on these pages, its later declaration can override earlier shell declarations.
- `.staff-panel`, `.staff-table`, `.staff-toolbar`, `.form-group`, and `.document-status` are shared across more than one HR workspace or feature.
- `css/dashboard.css` is itself a large shared stylesheet (about 21.1 KB / 201 selector blocks) containing sidebar/shell, account management, onboarding, HR verification, staff nurse dashboard, Nursing Superintendent, and Super Admin sections.
- The same base shell classes are used on HR pages and Nursing Profile. Extracting a page stylesheet without isolating these shared classes would risk changing layout or mobile behavior.

### 3. HTML and workspace observations

- The four individual HR workspace pages load their own JavaScript entry points; their CSS is shared.
- `nursing_profile.html` loads `js/nursing-profile.js` and uses the shared Nursing Staff stylesheet; it does not currently load a dedicated Nursing Profile stylesheet.
- `nursing_staff.html` is the HR workspace landing/records page and includes Create Employee, Reserve Employee, Document Verification, and Nursing Staff Records workspace cards.
- The inspected Nursing Staff Records filter still includes `on_leave`, `left`, and `retired` values in addition to active/inactive. This is a UI observation only; no filter change is made in this architecture phase.
- HR page navigation markup is repeated across the inspected pages. Shared menu rendering already exists in JavaScript; HTML nav replacement should be handled separately and only after confirming the renderer's mount contract and page-specific fallback behavior.

### 4. Safe extraction plan

Do not split the stylesheet by simply cutting comment sections. First classify selectors by actual HTML/JS usage and shared ownership. Proposed eventual stylesheet boundaries:

- `css/components/dashboard-shell.css`: shared layout, sidebar, header, responsive shell (single owner).
- `css/pages/hr-create-employee.css`: create employee form and notification-only rules.
- `css/pages/hr-reservations.css`: reserved-ID list, reservation status, reservation dialogs/actions.
- `css/pages/hr-document-verification.css`: document queue, document cards, review actions/status.
- `css/pages/hr-nursing-staff-records.css`: staff search, filters, table, record actions.
- `css/pages/nursing-profile.css`: Nursing Profile directory, summary cards, profile modal.
- Keep genuinely shared primitives in a shared component stylesheet; avoid duplicate definitions across page styles.

Before extraction, use HTML class/ID references and JS-generated class names to verify each selector. Preserve stylesheet load order during migration and add explicit page root scopes where practical. Do not rename classes or alter markup/JS behavior as part of a CSS-only extraction.

## Phase 1 guardrails

- No production branch changes, merge, or deployment.
- No database, RLS, role, permission, invitation, approval, or workflow changes.
- No changes to the current HTML/CSS/JS behavior in this audit commit.
- Test each affected page at desktop and mobile widths after any future extraction; also verify menu toggle, sign-out, forms, document actions, reservation actions, and Nursing Profile modal.

## Next implementation gate

The next safe step is to map JavaScript-generated selectors and page-specific stylesheet usage, then extract one low-risk isolated page style at a time on this branch. Do not migrate the shared dashboard shell or change navigation markup until the renderer contract is verified.

## Completed on the architecture branch — first isolated extraction

The Nursing Profile digital ID directory/modal styles have now been extracted as the first low-risk page-specific stylesheet:

- Added `css/pages/nursing-profile.css` with the Nursing Profile directory, ID card, detail grid, and modal selectors.
- Updated `nursing_profile.html` to load the dedicated stylesheet after the shared HR stylesheet.
- Removed the extracted 87-line profile-only section from `css/nursing_staff.css`.
- Confirmed the new stylesheet is loaded by the page, the profile-specific selector family is absent from the shared stylesheet, and both stylesheets have balanced opening/closing braces.

This is source-level verification only. A live browser visual/regression test has not yet been performed. Keep the branch unmerged until the Nursing Profile page, modal, responsive layout, menu toggle, and sign-out are tested in a browser.

A second isolated extraction is complete:

- Added `css/pages/hr-workspaces.css` for the `body.hr-staff-management-page` landing-page overrides.
- Updated `nursing_staff.html` to load it after `css/nursing_staff.css`.
- Removed the HR landing-only override section from the shared stylesheet.
- Verified the HR landing override selector family is absent from the shared file and present in the dedicated file; both page stylesheets and the remaining shared stylesheet have balanced braces.

The shared `nursing_staff.css` is now approximately 22.5 KB, down from approximately 32.8 KB at the start of this audit. This reduction reflects moving page-specific styles, not removing feature behavior. Browser visual/regression testing remains outstanding.

Two further page-specific CSS extractions are complete:

- `css/pages/hr-document-verification.css`: moved the document queue/card/status/preview/review-action rules and their mobile layout rules out of `css/nursing_staff.css`; `hr-document-verification.html` loads the new file after the shared stylesheet.
- `css/pages/hr-reservations.css`: moved only the selectors unique to the Reserved Employee IDs page (panel overflow, refresh button, reservation table hover/first-column styling); `hr-reserved-employee-ids.html` loads the new file after the shared stylesheet.
- Reservation status classes and shared link-reserved-ID button styles remain in the shared stylesheet because their usage is not safely page-exclusive.

Source-level verification after extraction confirms each new stylesheet is linked by its intended page, the extracted document/reservation selector groups are no longer in the shared stylesheet, and all affected stylesheets have balanced braces. Browser visual and interaction regression testing is still required before merge/deploy.

## JavaScript feature extraction — first module

The Staff Nurse dashboard overview has been extracted from the large dashboard page script:

- Added `js/features/dashboard/staff-nurse-overview.js`.
- Moved the existing read-only profile/duty/ward/attendance summary function into the feature module.
- Injected `supabase` and the authenticated `profile` as explicit dependencies instead of reading the dashboard module's mutable `currentProfile` global.
- Updated `js/dashboard.js` to import the feature and call it with the current session profile.
- No query, table, RPC, hospital filter, displayed status, or workflow logic was intentionally changed.

Source-level checks: feature import exists, the inline function is removed, the feature exports the injected-dependency function, no `currentProfile` global reference remains inside the extracted feature, one invocation exists, and braces are balanced. This is not a substitute for browser/runtime testing; Staff Nurse dashboard, duty status, ward fallback, attendance summary, and mobile navigation must be regression-tested before merge/deploy.

## JavaScript feature extraction — HR Manager overview

- Added `js/features/dashboard/hr-overview.js`.
- Moved HR Manager's hospital-scoped staff/document count cards and their rendering into the feature module.
- The feature receives `supabase` and the authenticated `profile` as explicit dependencies.
- `js/dashboard.js` now delegates HR overview initialization to this feature.
- Existing hospital_id filters, table names, count conditions, labels, and error handling were retained.

Source-level verification confirms both extracted dashboard feature modules are imported, delegated to with injected dependencies, no longer read the dashboard's mutable `currentProfile` global, and have balanced braces. Browser testing remains pending; HR overview cards and Staff Nurse overview/duty/ward/attendance summaries must be checked before merge/deploy.

## JavaScript feature extraction — Super Admin and Nursing Superintendent

- Added `js/features/dashboard/super-admin-overview.js`: read-only assigned-hospital summary cards, hospital overview, and role-specific navigation.
- Added `js/features/dashboard/nursing-superintendent-overview.js`: hospital-scoped staff, department, ward, and today's attendance overview.
- Updated `js/dashboard.js` to pass the existing Supabase client and authenticated profile to each feature.
- Removed the corresponding inline implementations from the page controller.
- Preserved the original hospital_id filters, query selections, metrics, navigation behavior, and read-only scope.

Source-level verification confirms both modules are imported and called, their original inline functions are removed, no mutable `currentProfile` global is read inside the modules, expected hospital filters remain, and all four dashboard feature modules have balanced braces. Runtime/browser regression testing is still outstanding.

## JavaScript feature extraction — Ward Incharge assignments

- Added `js/features/dashboard/incharge-ward-assignment.js`.
- Moved the Nursing Superintendent's Ward Incharge selection, active ward loading, current assignment display, and save/update flow into a feature module.
- Injected Supabase, authenticated profile, account section mount point, and message renderer.
- Feature-owned UI state now lives inside the module initializer rather than as dashboard-page globals.
- Preserved the existing hospital_id filters, profile/ward lookup conditions, assignment upsert conflict key, deactivation behavior for removed assignments, and success/error messages.

Source-level checks confirm the dashboard imports and initializes the module, the four original inline functions are removed, the feature has no mutable `currentProfile` dependency, all five hospital-scoped query filters remain, and braces are balanced. This feature writes assignment records by design, so its existing save workflow must be explicitly exercised in a test hospital before merge/deploy.

## JavaScript feature extraction — account workflows and staff navigation

The dashboard's remaining high-coupling account and staff-navigation areas have been decomposed into injected-dependency feature modules:

- `js/features/dashboard/staff-navigation.js`: mobile sidebar behavior, Staff Nurse dashboard/profile navigation, embedded module workspace navigation, and Staff Nurse dashboard card visibility.
- `js/features/dashboard/staff-profile-review.js`: HR/Hospital Admin submitted-profile queue, signed document previews, approve/correction actions, and refresh behavior.
- `js/features/dashboard/ns-invitation-manager.js`: Hospital Admin active Nursing Superintendent invitation list and retry-email workflow.
- `js/features/dashboard/supervisor-request-review.js`: Hospital Admin pending Nursing Supervisor request list, approval/rejection, and refresh workflow.
- `js/features/dashboard/hospital-admin-accounts.js`: Super Admin assigned-hospital Hospital Admin account listing and management.
- `js/features/dashboard/account-form-actions.js`: role-gated Super Admin Hospital Admin creation, Hospital Admin NS invitation, and NS Supervisor request form submissions.

Each module receives the existing authenticated profile and only the runtime dependencies it needs. The dashboard page remains the coordinator and retains session protection, role setup, and shared page-level messaging. No role names, menu definitions, role checks, edge-function names, request payloads, approval decisions, invitation rules, or database/RLS policies were changed.

Source-level verification performed:
- Dashboard imports and initializer calls exist for all extracted modules.
- Corresponding inline function implementations were removed from `js/dashboard.js`.
- Extracted modules no longer read the mutable `currentProfile` global.
- Existing hospital_id filters, signed URL generation, invitation retry action, supervisor review action, and account-management edge-function calls remain present.
- Module braces are balanced and the dashboard's old extracted function names are absent.

The dashboard controller is now approximately 22.2 KB / 641 lines and imports 11 dedicated dashboard feature modules, compared with approximately 84.7 KB / 2,227 lines before the feature extraction work. This is a source-size reduction, not a measured page-load performance improvement.

## Verification status and merge gate

GitHub source-level checks are complete for the current branch. A browser/runtime test environment was not available in this work session, so no claim is made that login, role-by-role rendering, iframe navigation, invitation retry, account management, staff profile review, or Ward Incharge assignment save behavior has passed end-to-end testing. The Ward Incharge assignment feature writes records and must be exercised in a non-production/test hospital before merge.

Keep this branch isolated. Do not merge or deploy to GitHub Pages until browser regression testing passes for all configured roles and the workflows listed above. The production `main` branch remains untouched.

## Automated JavaScript syntax validation — passed

A GitHub Actions workflow was added at `.github/workflows/nursync-source-validation.yml`. On the latest dashboard workflow fixes, the run completed successfully:

- Workflow: NurSync source validation
- Run: [#6 — successful](https://github.com/sachin9974/nursync/actions/runs/50832632874)
- Job: JavaScript syntax
- Result: all 43 JavaScript files in `js/` passed Node.js module syntax validation.

This confirms JavaScript syntax only. It does not prove that DOM bindings, role-specific runtime behavior, Supabase queries, invitations, approvals, or write operations work in a browser.
