-- NurSync Phase 3: read-only production security inventory.
-- Safe to run in Supabase SQL Editor. This file performs SELECTs only.
-- These queries do not simulate authenticated JWT sessions or prove RLS behavior.

-- 1. RLS coverage for public tables.
select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by c.relname;

-- 2. RLS policy inventory.
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- 3. SECURITY DEFINER functions and execution grants.
select p.proname,
       pg_get_function_identity_arguments(p.oid) as arguments,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
       p.proconfig as function_configuration
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef
order by p.proname;

-- 4. Anonymous table grants. RLS does not remove table-level privileges.
select table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and grantee = 'anon'
order by table_name, privilege_type;

-- 5. Private Storage buckets and object policies.
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
order by name;

select policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
order by policyname;

-- 6. Identity/hospital profile inventory (counts only; no personal data).
select count(*) as profile_count,
       count(distinct id) as distinct_auth_user_ids,
       count(*) filter (where hospital_id is null) as profiles_without_hospital
from public.profiles;

-- IMPORTANT: authenticated RLS, RPC and Storage allow/deny tests must use
-- real JWT sessions for each role and two distinct hospital tenants.
