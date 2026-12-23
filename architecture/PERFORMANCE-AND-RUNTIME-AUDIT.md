# NurSync Runtime and Page-Weight Audit

Branch: `architecture/nursync-modular-foundation`
Audit type: Static source/import-graph analysis plus CI checks
Runtime browser profiling: Not performed
Production: Unchanged; no merge or deployment.

## 1. Verified repository graph

Latest successful CI audit on current branch HEAD: [Run #703](https://github.com/sachin9974/nursync/actions/runs/51329823074) passed the complete source-validation workflow. The detailed graph metrics below were recorded by the immediately preceding audit [Run #651](https://github.com/sachin9974/nursync/actions/runs/51224789076):

- 117 JavaScript modules.
- 21 HTML module entrypoints plus one explicitly declared standalone compatibility entrypoint.
- 117/117 modules reachable from an approved entrypoint.
- 0 unreachable/orphan modules.
- 0 local JavaScript import cycles.

The tenant-scope consistency guard is now composed by `js/application/runtime.js`; the runtime exposes it as a client-side consistency check. Control Plane, plugin registry, event bus, policy catalog and circuit breaker are also reachable through the authenticated dashboard runtime. These client foundations do not replace Supabase RLS or server authorization.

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

| Dashboard asset graph | Current source weight |
|---|---:|
| Initial JS source | 76,711 B across 26 modules |
| Initial CSS source | 28,526 B across 3 files |
| Initial JS + CSS | 105,237 B |
| Lazy role-module pool (potential) | 101,215 B across 30 modules |

The lazy pool is an upper bound across all dynamically imported modules; a real role visit loads only the modules requested by that role. These are uncompressed source-graph estimates, not measured network or browser speed results.

## 3. Current heaviest page

`nursing-handover.html` remains the largest initial page source graph:

- JavaScript: 143,711 B across 25 modules.
- CSS: 44,642 B across 3 files.
- Combined JS + CSS source: 188,353 B.

The handover feature remains the highest-weight page and contains clinical workflow orchestration plus role-specific views. It also contains a one-second due-countdown refresh. This warrants a separate carefully scoped profiling/refactor pass. Do not split or alter clinical handover logic without role-based browser tests and a clinical workflow regression review.

All other audited pages also remain within the CI source-weight budgets; see the page-weight workflow artifact for the full per-page report.

## 4. CI page-weight budgets

A new `scripts/audit-page-weight.mjs` CI check follows static imports separately from dynamic imports and totals local CSS imports. Current guardrails:

- Initial JavaScript source: 160,000 B maximum per page.
- CSS source: 60,000 B maximum per page.
- Initial combined JavaScript + CSS: 220,000 B maximum per page.

All 21 pages pass these initial source-weight budgets. The numbers are guardrails for regression detection, not performance service-level objectives. They exclude browser runtime cost, image/font payloads, compression, remote dependencies, Supabase latency and data volume.

## 5. Latest CI validation

The latest successful current-head run ([Run #703](https://github.com/sachin9974/nursync/actions/runs/51329823074)) passed all workflow steps. The detailed prior run #651 recorded 321/321 core tests, validated 117 JavaScript files, checked 178 relative imports and 180 local HTML assets/links, and found 117 reachable modules, zero orphans and zero import cycles. All page source-weight budgets passed. The policy validator includes a conservative tripwire for common OR tautologies; it is not a SQL parser and does not replace authenticated staging tests.

## 6. What this audit proves — and does not prove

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

## 7. Next safe performance sequence

1. Run authenticated browser regression for all eight roles on the architecture branch, especially dashboard load, sidebar navigation, account forms, HR profile review, logout and staff dashboard.
2. Measure cold load and repeat navigation on a representative mobile device/network; capture browser performance and network timings.
3. Profile the Nursing Handover page before splitting its approximately 144 KB initial JavaScript source graph. Keep patient handover, common ward handover, acknowledgements, alerts and audit flows behavior-identical.
4. Investigate data-loading waterfalls and duplicate requests using browser network traces; do not guess at query consolidation.
5. Keep production untouched until the Super Admin aggregate-only RLS blocker is resolved and staging role/two-hospital tests pass.

## 8. Release status

The dashboard lazy-loading change and current source graph are source-validated and CI-tested, but authenticated browser regression has not yet been performed. It is not approved for production deployment. No production code, database policies, Edge Functions or clinical workflow behavior were changed by this audit.
