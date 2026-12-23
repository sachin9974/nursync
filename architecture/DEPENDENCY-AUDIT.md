# NurSync dependency audit — Phase 1

## Branch
`architecture/nursync-modular-foundation`

## Core compatibility layer
- `js/core/auth.js` re-exports `login`, `logout`, `getSession`, and `getProfile` from the existing `js/auth.js`.
- `js/core/supabase.js` re-exports the existing `supabase` client from `js/supabase.js`.
- The original implementations and current consumers remain unchanged.

## Verified direct consumers (sampled page modules)
| Module | Current direct imports | Risk |
|---|---|---|
| `js/dashboard.js` | auth, Supabase client, role sidebar renderer | High — multi-role dashboard and account workflows |
| `js/nursing-handover.js` | Supabase client, auth, role sidebar | High — clinical handover and acknowledgement workflow |
| `js/nursing-profile.js` | Supabase client, auth, nursing staff sidebar and data helpers | Medium/high — HR nursing records |
| `js/nursing_staff.js` | Supabase client, auth, sidebar, data and table components | Medium/high — staff records |
| `js/attendance.js` | Supabase client, auth, role sidebar | High — attendance records |
| `js/patients.js` | Supabase client, auth, role sidebar | High — patient information |
| `js/app.js` | auth | High — shared session guard / page initialization |
| `js/login.js` | auth | Critical — sign-in and profile validation |

This is a targeted import sample, not a claim that every repository import has been exhaustively enumerated.

## Dependency observations
1. Most page modules still import the legacy root-level core files directly.
2. The sidebar system already has a shared configuration and renderer; do not duplicate it in page modules.
3. Authentication and the Supabase client are shared runtime dependencies. A broad import rewrite would create a large regression surface.
4. Dashboard has now been decomposed into injected-dependency feature modules on the isolated architecture branch; browser regression testing is still pending. Nursing handover remains a large, high-risk module and should be decomposed only after its acknowledgement/data dependencies are mapped and behaviour tests are available.
5. A facade-only change does not improve runtime performance by itself; it is a migration seam, not a performance fix.

## Safe migration decision
Do not migrate login, session initialization, attendance, patient access, or handover consumers until a browser-based regression pass can be run. Dashboard account and role workflows have been extracted on the isolated branch with existing checks and payloads retained; the entire dashboard still requires browser-based regression before merge/deploy. Keep the compatibility facades in place.

## Minimum regression checklist before changing shared imports
- Sign in with valid credentials and reject invalid credentials.
- Restore an existing session after refresh.
- Load the current user's profile and reject inactive/missing profiles.
- Sign out from Dashboard, Nursing Profile, Attendance, Patients, and Handover.
- Verify each configured role sees its agreed menu.
- Verify staff nurse patient access remains read-only and hospital-scoped.
- Verify invitation and approval workflows are unchanged.
- Verify no role access is granted solely by hiding/showing a menu item.

## Protected scope
No database, RLS, Supabase policy, Edge Function authorization, role permission, menu definition, invitation rule, approval workflow, account lifecycle, or production deployment change is included in this audit.

## Dashboard decomposition status

The architecture branch now contains feature modules for role-specific overviews, Ward Incharge assignments, Staff Nurse navigation, HR profile review, NS invitations, Supervisor request review, Hospital Admin account management, and role-gated account form actions. These are source-level modularization changes only. No browser/runtime regression pass has yet been completed, and no claim is made that the workflows have been end-to-end tested.
