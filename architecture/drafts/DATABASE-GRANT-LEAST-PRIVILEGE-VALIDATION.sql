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
      and c.relkind = 'S'
      and (
        has_sequence_privilege('anon', c.oid, 'USAGE')
        or has_sequence_privilege('anon', c.oid, 'SELECT')
        or has_sequence_privilege('anon', c.oid, 'UPDATE')
      )
  ) then
    raise exception 'FAIL: anon retains a public-schema sequence privilege';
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

  if has_function_privilege('anon', 'public.nms_is_operational_manager()'::regprocedure, 'EXECUTE') then
    raise exception 'FAIL: anon can directly execute nms_is_operational_manager';
  end if;

  if not has_function_privilege('authenticated', 'public.nms_is_operational_manager()'::regprocedure, 'EXECUTE') then
    raise exception 'FAIL: authenticated lost nms_is_operational_manager required by RLS';
  end if;

  if exists (
    select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.oid in (
         'public.nms_set_handover_alert_timestamps()'::regprocedure,
         'public.nms_touch_handover_updated_at()'::regprocedure,
         'public.nms_update_staff_timestamp()'::regprocedure
       )
       and (
         has_function_privilege('anon', p.oid, 'EXECUTE')
         or has_function_privilege('authenticated', p.oid, 'EXECUTE')
       )
  ) then
    raise exception 'FAIL: a trigger-only function remains directly executable by browser roles';
  end if;

  for v_creator in select unnest(array['postgres','supabase_admin']) loop
    if not exists (
      select 1 from pg_roles where rolname = v_creator
    ) then
      raise exception 'FAIL: expected default-privilege owner % is missing', v_creator;
    end if;

    -- Global default ACLs use defaclnamespace = 0. If no explicit row exists,
    -- PostgreSQL's built-in function default is PUBLIC EXECUTE; acldefault()
    -- makes that implicit privilege visible to this validation.
    if exists (
      select 1
        from pg_roles owner
        left join pg_default_acl d
          on d.defaclrole = owner.oid
         and d.defaclnamespace = 0
         and d.defaclobjtype = 'f'
        cross join lateral aclexplode(
          COALESCE(d.defaclacl, acldefault('f', owner.oid))
        ) a
       where owner.rolname = v_creator
         and a.grantee = 0
         and a.privilege_type = 'EXECUTE'
    ) then
      raise exception 'FAIL: global default PUBLIC EXECUTE remains for functions created by %', v_creator;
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
          or (a.grantee = 0 and d.defaclobjtype = 'f' and a.privilege_type = 'EXECUTE')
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
