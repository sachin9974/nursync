# NurSync Runtime and Page-Weight Audit

Branch: `architecture/nursync-modular-foundation`
Audit type: Static source/import-graph analysis plus CI checks
Runtime browser profiling: Not performed
Production: Unchanged; no merge or deployment.

## 1. Verified repository graph

Latest successful CI audit found:

- 49 JavaScript modules.
- 21 HTML module entrypoints.
- 41 modules reachable from page entrypoints (static or dynamic imports).
- 8 unreachable foundation modules.
- 0 local JavaScript import cycles.

The eight currently unreachable modules are all intentional architecture foundations under `js/core/`:

- `auth.js` and `supabase.js` compatibility facades.
- `control-plane.js`.
- `tenant-scope.js`.
- `policy-catalog.js`.
- `plugin-registry.js`.
- `event-bus.js`.
- `circuit-breaker.js`.

They remain isolated until their trust providers, backend contracts and page-by-page regression requirements are ready. The audit does not mark them as defects.

## 2. Dashboard lazy-loading optimization

Before this change, `dashboard.js` statically imported all role-specific feature modules. A dashboard visit therefore loaded code for unrelated roles before the authenticated profile was known.

The dashboard now keeps only its bootstrap, Supabase client and shared role-sidebar renderer in the static import graph. After `getSession()` and `getProfile()` resolve and the role is validated, it dynamically imports the role-relevant modules:

- Staff Nurse: staff navigation and Staff Nurse overview.
- HR Manager: HR overview and staff-profile review.
- Super Admin: aggregate dashboard and Hospital Admin account management.
- Hospital Admin: profile review, NS invitation manager and Supervisor request review.
- Nursing Superintendent: NS overview, account form actions and ward-assignment manager.

The common mobile/sidebar helper is loaded after role verification. Existing role checks, function arguments, form handlers and ownership boundaries are retained. No backend or database behavior was changed.

### Measured source-weight change

The CI asset audit compares the old static-import baseline with the new role-lazy version. These are uncompressed source bytes, not browser transfer measurements.

| Dashboard asset graph | Before | After |
|---|---:|---:|
| Initial JS source | 97,980 B | 31,064 B |
| Initial CSS source | 28,526 B | 28,526 B |
| Initial JS + CSS | 126,506 B | 59,590 B |
| Lazy role-module pool (potential) | — | 67,386 B |

Initial JavaScript source decreased by about 68%. The 67,386 B lazy pool is an upper bound across all dynamically imported modules; a real role visit loads only the modules requested by that role. This is a source-graph estimate, not a measured network or browser speed result.

## 3. Current heaviest page

`nursing-handover.html` remains the largest initial page source graph:

- JavaScript: 115,708 B across 6 modules.
- CSS: 44,642 B across 3 files.
- Combined JS + CSS source: 160,350 B.

The handover entry module itself is approximately 106.7 KB and contains many role-specific UI and data workflows. It also contains a one-second due-countdown refresh. This warrants a separate carefully scoped profiling/refactor pass. Do not split or alter clinical handover logic without role-based browser tests and a clinical workflow regression review.

Other notable source graphs include duty roster at 79,029 B combined and Nursing Staff at 73,650 B combined.

## 4. CI page-weight budgets

A new `scripts/audit-page-weight.mjs` CI check follows static imports separately from dynamic imports and totals local CSS imports. Current guardrails:

- Initial JavaScript source: 160,000 B maximum per page.
- CSS source: 60,000 B maximum per page.
- Initial combined JavaScript + CSS: 220,000 B maximum per page.

All 21 pages pass these initial source-weight budgets. The numbers are guardrails for regression detection, not performance service-level objectives. They exclude browser runtime cost, image/font payloads, compression, remote dependencies, Supabase latency and data volume.

## 5. What this audit proves — and does not prove

Proves:
- The role-specific dashboard modules are no longer static imports.
- The import graph has no local cycles.
- All current pages pass source-weight budgets.
- JavaScript syntax, core unit tests, local asset/import checks, approved-role validation, import graph and page-weight checks pass in CI.

Does not prove:
- Real-world load time, interaction latency or mobile-device smoothness.
- Authenticated role navigation and account workflows work in a browser after the dynamic import change.
- Supabase query count, database latency or Storage signed-URL latency has improved.
- Super Admin aggregate-only RLS is enforced.

## 6. Next safe performance sequence

1. Run authenticated browser regression for all eight roles on the architecture branch, especially dashboard load, sidebar navigation, account forms, HR profile review, logout and staff dashboard.
2. Measure cold load and repeat navigation on a representative mobile device/network; capture browser performance and network timings.
3. Profile the Nursing Handover page before splitting its 106 KB entry module. Keep patient handover, common ward handover, acknowledgements, alerts and audit flows behavior-identical.
4. Investigate data-loading waterfalls and duplicate requests using browser network traces; do not guess at query consolidation.
5. Keep production untouched until the Super Admin aggregate-only RLS blocker is resolved and staging role/two-hospital tests pass.

## 7. Release status

The dashboard lazy-loading change is source-validated and CI-tested, but authenticated browser regression has not yet been performed. It is not approved for production deployment. No production code, database policies, Edge Functions or clinical workflow behavior were changed by this audit.
