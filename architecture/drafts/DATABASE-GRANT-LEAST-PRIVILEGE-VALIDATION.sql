-- READ-ONLY ASSERTIONS — run on staging AFTER applying
-- DATABASE-GRANT-LEAST-PRIVILEGE-DRAFT.sql.
-- This script performs no data or privilege changes.

do $validation$
declare
  v_creator text;
  v_default record;
begin
  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r','p','v','m','f')
      and (
        has_table_privilege('anon', c.oid, 'SELECT')
        or has_table_privilege('anon', c.oid, 'INSERT')
        or has_table_privilege('anon', c.oid, 'UPDATE')
        or has_table_privilege('anon', c.oid, 'DELETE')
        or has_table_privilege('anon', c.oid, 'TRUNCATE')
        or has_table_privilege('anon', c.oid, 'REFERENCES')
        or has_table_privilege('anon', c.oid, 'TRIGGER')
        or has_table_privilege('anon', c.oid, 'MAINTAIN')
      )
  ) then
    raise exception 'FAIL: anon retains a public-schema table privilege';
  end if;

  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r','p')
      and (
        has_table_privilege('authenticated', c.oid, 'TRUNCATE')
        or has_table_privilege('authenticated', c.oid, 'REFERENCES')
        or has_table_privilege('authenticated', c.oid, 'TRIGGER')
        or has_table_privilege('authenticated', c.oid, 'MAINTAIN')
      )
  ) then
    raise exception 'FAIL: authenticated retains TRUNCATE/REFERENCES/TRIGGER/MAINTAIN';
  end if;

  for v_creator in select unnest(array['postgres','supabase_admin']) loop
    if not exists (
      select 1 from pg_roles where rolname = v_creator
    ) then
      raise exception 'FAIL: expected default-privilege owner % is missing', v_creator;
    end if;

    for v_default in
      select d.defaclobjtype, a.privilege_type, r.rolname as grantee
      from pg_default_acl d
      join pg_namespace n on n.oid = d.defaclnamespace
      cross join lateral aclexplode(d.defaclacl) a
      left join pg_roles r on r.oid = a.grantee
      join pg_roles owner on owner.oid = d.defaclrole
      where n.nspname = 'public'
        and owner.rolname = v_creator
        and (
          (r.rolname = 'anon' and d.defaclobjtype in ('r','S','f'))
          or (r.rolname = 'authenticated' and d.defaclobjtype = 'r'
              and a.privilege_type in ('TRUNCATE','TRIGGER','REFERENCES','MAINTAIN'))
        )
    loop
      raise exception 'FAIL: unsafe default privilege remains for creator %, object type %, grantee %, privilege %',
        v_creator, v_default.defaclobjtype, v_default.grantee, v_default.privilege_type;
    end loop;
  end loop;

  raise notice 'PASS: current anonymous grants, authenticated dangerous table grants (including MAINTAIN), and future-object defaults are hardened.';
end;
$validation$;

-- Manual regression checks remain mandatory:
-- * Confirm all eight application roles still complete their permitted CRUD.
-- * Confirm cross-hospital SELECT and writes remain denied.
-- * Confirm browser clients cannot TRUNCATE, create triggers or add FK refs.
-- * Confirm no anonymous page workflow relied on public table/function access.
-- * Verify Storage policies and bucket permissions separately.
