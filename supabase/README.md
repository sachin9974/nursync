# NurSync Supabase source

- `functions/` contains the 15 Edge Functions currently active in the live Supabase project.
- `config.toml` records the deployed JWT verification settings and the email worker import map.
- `migrations/` contains the seven database repair migrations applied during the December 19, 2026 workflow repair.
- No Supabase secrets, publishable keys, or service-role keys are stored here.

## Migration history limitation

The live project currently reports 39 applied database migrations. The repository previously had no migration SQL directory. The seven new repair migrations are now tracked, but the earlier 32 migration SQL files were not recoverable from the live migration metadata, which only exposes their version and name. A clean-room database bootstrap is therefore not fully reproducible until those earlier migration files are restored or a reviewed baseline snapshot is created.

## Function notes

- `hr-create-staff` remains deployed and tracked for compatibility, but the current HR UI uses the reserve/link Employee ID workflow instead.
- `create-test-role-accounts` is a test utility; do not use it for routine hospital onboarding.
