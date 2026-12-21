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
4. Dashboard and handover are the largest modules and should be decomposed only after dependency boundaries and behaviour tests are established.
5. A facade-only change does not improve runtime performance by itself; it is a migration seam, not a performance fix.

## Safe migration decision
Do not migrate login, session initialization, attendance, patient access, handover, or account-management consumers until a browser-based regression pass can be run. Keep the compatibility facades in place and migrate a low-risk consumer only when its page and role behaviour can be checked.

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
