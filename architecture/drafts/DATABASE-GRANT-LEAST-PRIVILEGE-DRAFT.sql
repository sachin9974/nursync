-- DESIGN DRAFT ONLY — DO NOT APPLY TO PRODUCTION.
-- Intended for a dedicated staging database after the Super Admin policy
-- remediation has been reviewed and role/JWT regression tests are ready.
--
-- Findings from the 2026-12-22 read-only production catalog audit:
-- * No anon/PUBLIC RLS policies were found on public tables.
-- * anon nevertheless has broad table privileges on nursing structure,
--   patient assignments, staff documents, staff history and document types.
-- * authenticated has TRUNCATE, TRIGGER and REFERENCES on several
--   operational tables. TRUNCATE is not governed by row-level security.
-- * No public views/materialized views/foreign tables were present.
--
-- This draft narrows database privileges without changing authenticated
-- SELECT/INSERT/UPDATE/DELETE grants. RLS policies remain the row-level gate.
-- Review application requirements before promoting to a migration.

begin;

-- Anonymous clients have no direct operational-table access. The app's
-- public login and invitation pages do not require anonymous table access.
revoke all privileges on all tables in schema public from anon;

-- Browser clients must never be able to truncate operational data or create
-- triggers / foreign-key references. CRUD access remains subject to RLS.
revoke truncate, trigger, references
  on all tables in schema public
  from anon, authenticated;

-- Explicitly keep sensitive service-only tables inaccessible to browser roles.
revoke all privileges on table
  public.notification_outbox,
  public.staff_id_reservations,
  public.user_invitations
from anon, authenticated;

commit;

-- Staging assertions (execute after the draft above, in a separate read-only
-- validation run):
-- 1. has_table_privilege('anon', table_oid, 'SELECT/INSERT/UPDATE/DELETE')
--    is false for every public table.
-- 2. has_table_privilege('authenticated', table_oid, 'TRUNCATE') is false
--    for every public table.
-- 3. has_table_privilege('authenticated', table_oid, 'TRIGGER') is false
--    for every public table.
-- 4. Existing authenticated CRUD workflows still pass role/tenant tests.
-- 5. Recheck default privileges for every role that owns/creates public tables;
--    future objects must not silently reintroduce anon or dangerous grants.
-- 6. Recheck Supabase-managed API exposure and PostgREST schema cache.
--
-- Important: this privilege draft is separate from the Super Admin aggregate
-- RLS draft. It does not itself make Super Admin aggregate-only.
