-- DESIGN DRAFT ONLY — DO NOT APPLY TO PRODUCTION.
-- Intended for a dedicated staging database after the Super Admin policy
-- remediation has been reviewed and role/JWT regression tests are ready.
--
-- Findings from the 2026-12-22 read-only production catalog audit:
-- * No anon/PUBLIC RLS policies were found on public tables.
-- * anon nevertheless has broad table privileges on nursing structure,
--   patient assignments, staff documents, staff history and document types.
-- * authenticated has TRUNCATE, TRIGGER, REFERENCES and MAINTAIN on
--   operational tables; anon has MAINTAIN on its nine broadly-granted tables.
--   These privileges are not constrained by row-level security.
-- * No public views/materialized views/foreign tables were present.
-- * Live catalog privilege checks found anon MAINTAIN on 9 tables and
--   authenticated MAINTAIN on 10 tables (one additional table).
--
-- This draft narrows database privileges without changing authenticated
-- SELECT/INSERT/UPDATE/DELETE grants. RLS policies remain the row-level gate.
-- Review application requirements before promoting to a migration.

begin;

-- Anonymous clients have no direct operational-table access. The app's
-- public login and invitation pages do not require anonymous table access.
revoke all privileges on all tables in schema public from anon;
revoke all privileges on all sequences in schema public from anon;

-- Browser clients must never be able to truncate/maintain operational data
-- or create triggers / foreign-key references. CRUD remains subject to RLS.
revoke truncate, trigger, references, maintain
  on all tables in schema public
  from anon, authenticated;

-- Existing helper/trigger function grants found in the live catalog audit.
-- The operational-manager helper is needed by authenticated RLS policies,
-- but anonymous callers do not need to invoke it directly.
revoke execute on function public.nms_is_operational_manager()
  from anon;

-- These functions are invoked by table triggers, not by browser RPC calls.
-- Trigger execution does not require the caller to hold EXECUTE on the function.
revoke all on function public.nms_set_handover_alert_timestamps()
  from public, anon, authenticated;
revoke all on function public.nms_touch_handover_updated_at()
  from public, anon, authenticated;
revoke all on function public.nms_update_staff_timestamp()
  from public, anon, authenticated;

-- Explicitly keep sensitive service-only tables inaccessible to browser roles.
revoke all privileges on table
  public.notification_outbox,
  public.staff_id_reservations,
  public.user_invitations
from anon, authenticated;

-- Future objects: the live default ACL audit found permissive defaults for
-- both postgres and supabase_admin creators (anon receives table, sequence
-- and function privileges; authenticated receives broad table privileges).
-- Remove those defaults for BOTH observed creator roles.
alter default privileges for role postgres in schema public
  revoke all privileges on tables from anon;
alter default privileges for role postgres in schema public
  revoke all privileges on sequences from anon;
alter default privileges for role postgres in schema public
  revoke all privileges on functions from anon;
-- PUBLIC function EXECUTE is a global PostgreSQL default; a schema-scoped
-- revoke cannot cancel it. This intentionally hardens future functions
-- created by this owner in every schema, so review non-public schema callers.
alter default privileges for role postgres
  revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke truncate, trigger, references, maintain on tables from authenticated;

alter default privileges for role supabase_admin in schema public
  revoke all privileges on tables from anon;
alter default privileges for role supabase_admin in schema public
  revoke all privileges on sequences from anon;
alter default privileges for role supabase_admin in schema public
  revoke all privileges on functions from anon;
alter default privileges for role supabase_admin
  revoke execute on functions from public;
alter default privileges for role supabase_admin in schema public
  revoke truncate, trigger, references, maintain on tables from authenticated;

commit;

-- Staging assertions (execute after the draft above, in a separate read-only
-- validation run):
-- 1. anon has no table or sequence privileges in the public schema.
-- 2. has_table_privilege('authenticated', table_oid, 'TRUNCATE') is false
--    for every public table.
-- 3. has_table_privilege('authenticated', table_oid, 'TRIGGER') is false
-- 3. has_table_privilege('authenticated', table_oid, 'REFERENCES') is false.
-- 4. has_table_privilege('anon/authenticated', table_oid, 'MAINTAIN') is false
--    for every public table.
-- 4. Existing authenticated CRUD workflows still pass role/tenant tests.
-- 5. Recheck default privileges for every role that owns/creates public tables;
--    future objects must not silently reintroduce anon or PUBLIC function EXECUTE.
-- 6. Recheck Supabase-managed API exposure and PostgREST schema cache.
--
-- Important: this privilege draft is separate from the Super Admin aggregate
-- RLS draft. It does not itself make Super Admin aggregate-only.
