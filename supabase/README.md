# NurSync Supabase source

- `functions/` contains the 15 Edge Functions currently active in the live Supabase project.
- `config.toml` records the deployed JWT verification settings and the email worker import map.
- `migrations/` contains the eight database repair migrations applied during the December 19, 2026 workflow repair.
- No Supabase secrets, publishable keys, or service-role keys are stored here.

## Migration history limitation

The live project currently reports 40 applied database migrations. The repository previously had no migration SQL directory. The eight new repair migrations are now tracked, but the earlier 32 migration SQL files were not recoverable from the live migration metadata, which only exposes their version and name. A clean-room database bootstrap is therefore not fully reproducible until those earlier migration files are restored or a reviewed baseline snapshot is created.

## Function notes

- `hr-create-staff` is retained as a disabled `410 Gone` stub; the current HR workflow uses Employee ID reservation and existing-account linking.
- `create-test-role-accounts` is retained as a disabled `403` stub; live test-account creation is not permitted.
