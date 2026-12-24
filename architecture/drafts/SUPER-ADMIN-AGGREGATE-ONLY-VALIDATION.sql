-- READ-ONLY VALIDATION — run only on a staging database AFTER applying
-- the Super Admin aggregate-only candidate migration.
-- This script raises an exception on a failed assertion and changes no data.

do $validation$
declare
  v_manager_definition text;
  v_clinical_definition text;
  v_operational_definition text;
  v_aggregate_oid oid;
  v_aggregate_definition text;
  v_policy record;
  v_table text;
  v_manager_policy_count integer;
  v_clinical_policy_count integer;
  v_operational_policy_count integer;
  v_required_exclusion_policy_count integer;
  v_primary_ward_definition text;
  v_attendance_check_in_definition text;
  v_attendance_check_out_definition text;
begin
  v_manager_definition := pg_get_functiondef('public.nms_is_manager()'::regprocedure);
  v_clinical_definition := pg_get_functiondef('public.nms_is_clinical_leader()'::regprocedure);
  v_operational_definition := pg_get_functiondef('public.nms_is_operational_manager()'::regprocedure);

  if lower(v_manager_definition) like '%super_admin%' then
    raise exception 'FAIL: nms_is_manager still includes Super Admin';
  end if;

  if lower(v_clinical_definition) like '%super_admin%' then
    raise exception 'FAIL: nms_is_clinical_leader still includes Super Admin';
  end if;

  if lower(v_operational_definition) like '%super_admin%' then
    raise exception 'FAIL: nms_is_operational_manager still includes Super Admin';
  end if;

  -- Preserve the existing operational roles; only Super Admin is removed.
  if lower(v_manager_definition) not like '%hospital_admin%'
     or lower(v_manager_definition) not like '%nursing_superintendent%'
     or lower(v_manager_definition) not like '%deputy_superintendent%'
     or lower(v_manager_definition) not like '%assistant_nursing_superintendent%' then
    raise exception 'FAIL: nms_is_manager lost an approved nursing leadership role';
  end if;

  if lower(v_clinical_definition) not like '%hospital_admin%'
     or lower(v_clinical_definition) not like '%nursing_superintendent%'
     or lower(v_clinical_definition) not like '%deputy_superintendent%'
     or lower(v_clinical_definition) not like '%assistant_nursing_superintendent%' then
    raise exception 'FAIL: nms_is_clinical_leader lost an approved nursing leadership role';
  end if;

  select count(*) into v_manager_policy_count
    from pg_policies
   where schemaname in ('public', 'storage')
     and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ilike '%nms_is_manager%';

  select count(*) into v_clinical_policy_count
    from pg_policies
   where schemaname in ('public', 'storage')
     and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ilike '%nms_is_clinical_leader%';

  select count(*) into v_operational_policy_count
    from pg_policies
   where schemaname in ('public', 'storage')
     and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ilike '%nms_is_operational_manager%';

  if v_manager_policy_count <> 10 then
    raise exception 'FAIL: expected 10 manager-helper policy paths, found %', v_manager_policy_count;
  end if;
  if v_clinical_policy_count <> 3 then
    raise exception 'FAIL: expected 3 clinical-leader policy paths, found %', v_clinical_policy_count;
  end if;
  if v_operational_policy_count <> 10 then
    raise exception 'FAIL: expected 10 operational-manager policy paths, found %', v_operational_policy_count;
  end if;

  -- Audit-log access must still flow through the manager helper, and users
  -- must retain only their own profile row after Super Admin leaves that helper.
  if not exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and tablename = 'audit_logs'
       and policyname = 'NMS read audit logs'
       and coalesce(qual, '') ilike '%nms_is_manager%'
  ) then
    raise exception 'FAIL: audit-log policy no longer uses the manager helper';
  end if;

  if not exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and tablename = 'profiles'
       and policyname = 'NMS read permitted profiles'
       and coalesce(qual, '') ilike '%auth.uid()%'
       and coalesce(qual, '') ilike '%nms_is_manager%'
  ) then
    raise exception 'FAIL: profile policy must retain own-profile access and manager access';
  end if;

  select p.oid, pg_get_functiondef(p.oid)
    into v_aggregate_oid, v_aggregate_definition
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'nms_super_admin_aggregate_summary'
     and pg_get_function_identity_arguments(p.oid) = 'p_day_start timestamp with time zone, p_day_end timestamp with time zone';

  if v_aggregate_oid is null then
    raise exception 'FAIL: aggregate summary RPC is missing';
  end if;

  if not (select p.prosecdef from pg_proc p where p.oid = v_aggregate_oid) then
    raise exception 'FAIL: aggregate summary RPC must be SECURITY DEFINER';
  end if;

  if (select p.provolatile from pg_proc p where p.oid = v_aggregate_oid) <> 's' then
    raise exception 'FAIL: aggregate summary RPC must be STABLE';
  end if;

  if pg_get_function_result(v_aggregate_oid) <> 'jsonb' then
    raise exception 'FAIL: aggregate summary RPC must return jsonb only';
  end if;

  if not exists (
    select 1
      from pg_proc p
     where p.oid = v_aggregate_oid
       and coalesce(p.proconfig, '{}'::text[]) @> array['search_path=""']::text[]
  ) then
    raise exception 'FAIL: aggregate summary RPC must pin an empty search_path';
  end if;

  if lower(v_aggregate_definition) not like '%auth.uid()%'
     or lower(v_aggregate_definition) not like '%p.role = ''super_admin''%'
     or lower(v_aggregate_definition) not like '%p.is_active is true%' then
    raise exception 'FAIL: aggregate RPC is missing caller/active-role validation';
  end if;

  if has_function_privilege('anon', v_aggregate_oid, 'EXECUTE') then
    raise exception 'FAIL: anon can execute aggregate summary RPC';
  end if;

  if not has_function_privilege('authenticated', v_aggregate_oid, 'EXECUTE') then
    raise exception 'FAIL: authenticated cannot execute aggregate summary RPC';
  end if;

  -- The public RPC contract is intentionally small: no hospital ID parameter
  -- and only the seven approved aggregate fields may be returned.
  if pg_get_function_identity_arguments(v_aggregate_oid)
       <> 'p_day_start timestamp with time zone, p_day_end timestamp with time zone'
     or position('p_hospital_id' in lower(v_aggregate_definition)) > 0 then
    raise exception 'FAIL: aggregate RPC accepts an unexpected scope parameter';
  end if;
  if lower(v_aggregate_definition) not like '%''patient_total''%'
     or lower(v_aggregate_definition) not like '%''nursing_staff_total''%'
     or lower(v_aggregate_definition) not like '%''today_present''%'
     or lower(v_aggregate_definition) not like '%''currently_working''%'
     or lower(v_aggregate_definition) not like '%''pending_approval''%'
     or lower(v_aggregate_definition) not like '%''completed_shifts''%'
     or lower(v_aggregate_definition) not like '%''department_patient_counts''%'
     or lower(v_aggregate_definition) like '%''department_total''%' then
    raise exception 'FAIL: aggregate RPC response does not match the approved seven-field contract';
  end if;

  if exists (
    select 1
      from aclexplode(coalesce(
        (select p.proacl from pg_proc p where p.oid = v_aggregate_oid),
        acldefault('f', (select p.proowner from pg_proc p where p.oid = v_aggregate_oid))
      )) a
     where a.grantee = 0
       and a.privilege_type = 'EXECUTE'
  ) then
    raise exception 'FAIL: PUBLIC can execute aggregate summary RPC';
  end if;

  -- Catch direct Super Admin grants on EVERY current public/Storage policy,
  -- not only the sensitive tables explicitly named below. Exclusion predicates
  -- such as role <> 'super_admin' are intentionally not treated as grants.
  if exists (
    select 1
      from pg_policies
     where schemaname in ('public', 'storage')
       and (
         lower(coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '(^|[^!<>])=[[:space:]]*''super_admin'''
         or lower(coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '=[[:space:]]*any[[:space:]]*\\([[:space:]]*array\\[[^]]*''super_admin'''
         or lower(coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '[[:space:]]in[[:space:]]*\\([[:space:]]*''super_admin'''
       )
  ) then
    raise exception 'FAIL: a public/Storage policy directly grants Super Admin row or object access';
  end if;

  -- Require every expected replacement policy to exist; a missing policy must
  -- not silently pass the exclusion loop below.
  select count(*) into v_required_exclusion_policy_count
    from pg_policies
   where (schemaname, policyname) in (
     ('public', 'NMS read own hospital'),
     ('public', 'NMS read departments'),
     ('public', 'NMS read wards'),
     ('public', 'NMS read nursing beds'),
     ('public', 'NMS read nursing buildings'),
     ('public', 'NMS read nursing floors'),
     ('public', 'NMS read nursing rooms'),
     ('public', 'NMS read shifts'),
     ('public', 'NMS authenticated read document types'),
     ('public', 'NMS read own roster'),
     ('public', 'NMS read staff'),
     ('public', 'NMS staff read own attendance'),
     ('public', 'NMS staff read own documents'),
     ('public', 'NMS incharge ward assignments read'),
     ('public', 'Staff Nurse reads own patient assignments'),
     ('storage', 'NMS staff view own documents'),
     ('storage', 'NMS authorized users view attendance photos'),
     ('storage', 'NMS authorized users view staff photos'),
     ('storage', 'NMS staff upload own attendance photos'),
     ('storage', 'NMS staff upload own documents'),
     ('storage', 'NMS staff upload own profile photos')
   );
  if v_required_exclusion_policy_count <> 21 then
    raise exception 'FAIL: expected 21 explicit Super Admin exclusion policies, found %',
      v_required_exclusion_policy_count;
  end if;

  -- Generic hospital-scoped SELECT policies must explicitly exclude Super Admin.
  -- These policies otherwise expose individual hospital structure/reference rows
  -- even though they do not name Super Admin directly.
  for v_policy in
    select schemaname, tablename, policyname, qual, with_check
      from pg_policies
     where (schemaname, policyname) in (
       ('public', 'NMS read own hospital'),
       ('public', 'NMS read departments'),
       ('public', 'NMS read wards'),
       ('public', 'NMS read nursing beds'),
       ('public', 'NMS read nursing buildings'),
       ('public', 'NMS read nursing floors'),
       ('public', 'NMS read nursing rooms'),
       ('public', 'NMS read shifts'),
       ('public', 'NMS authenticated read document types'),
       ('public', 'NMS read own roster'),
       ('public', 'NMS read staff'),
       ('public', 'NMS staff read own attendance'),
       ('public', 'NMS staff read own documents'),
       ('public', 'NMS incharge ward assignments read'),
       ('public', 'Staff Nurse reads own patient assignments'),
       ('storage', 'NMS staff view own documents'),
       ('storage', 'NMS authorized users view attendance photos'),
       ('storage', 'NMS authorized users view staff photos'),
       ('storage', 'NMS staff upload own attendance photos'),
       ('storage', 'NMS staff upload own documents'),
       ('storage', 'NMS staff upload own profile photos')
     )
  loop
    if lower(coalesce(v_policy.qual, '') || ' ' || coalesce(v_policy.with_check, '')) not like '%<>%super_admin%'
       and lower(coalesce(v_policy.qual, '') || ' ' || coalesce(v_policy.with_check, '')) not like '%!=%super_admin%' then
      raise exception 'FAIL: policy %.% lacks an explicit Super Admin exclusion',
        v_policy.tablename, v_policy.policyname;
    end if;
  end loop;

  -- Audit every permissive SELECT/ALL policy on operational and clinical
  -- tables, including policy names that this draft did not anticipate.
  -- PostgreSQL combines permissive policies with OR, so one unguarded policy
  -- is enough to bypass an otherwise-correct replacement policy.
  for v_policy in
    select schemaname, tablename, policyname, qual, with_check, roles, cmd, permissive
      from pg_policies
     where schemaname = 'public'
       and tablename = any (array[
         'profiles',
         'patients',
         'admissions',
         'nursing_staff',
         'staff_attendance',
         'staff_documents',
         'staff_employment_history',
         'duty_rosters',
         'nursing_staff_ward_assignments',
         'nursing_incharge_ward_assignments',
         'nursing_patient_assignments',
         'audit_logs',
         'hospitals',
         'departments',
         'wards',
         'nursing_beds',
         'nursing_buildings',
         'nursing_floors',
         'nursing_rooms',
         'shifts',
         'staff_document_types',
         'nursing_handovers',
         'nursing_handover_patients',
         'nursing_handover_ward',
         'nursing_handover_acknowledgements'
       ])
       and cmd in ('SELECT', 'ALL')
       and permissive = 'PERMISSIVE'
       and (
         roles @> array['authenticated']::name[]
         or roles @> array['public']::name[]
       )
  loop
    -- Do not infer safety from a role/helper substring: PostgreSQL OR semantics
    -- can make an otherwise guarded expression permissive. Every applicable
    -- policy must carry an explicit Super Admin exclusion in its own predicate.
    if lower(coalesce(v_policy.qual, '') || ' ' || coalesce(v_policy.with_check, '')) not like '%<>%super_admin%'
       and lower(coalesce(v_policy.qual, '') || ' ' || coalesce(v_policy.with_check, '')) not like '%!=%super_admin%'
       and lower(coalesce(v_policy.qual, '') || ' ' || coalesce(v_policy.with_check, '')) not like '%is distinct from%super_admin%' then
      raise exception 'FAIL: permissive policy %.% (%) lacks an explicit Super Admin exclusion',
        v_policy.tablename, v_policy.policyname, v_policy.cmd;
    end if;

    -- This is a deliberately conservative tautology tripwire, not a SQL parser.
    -- Reject common unconditional-true OR branches even when an exclusion
    -- substring is also present. Arbitrary expression equivalence still needs
    -- authenticated staging tests; this static check must never be called proof.
    if lower(coalesce(v_policy.qual, '') || ' ' || coalesce(v_policy.with_check, '')) ~
         '(^|[[:space:](])or[[:space:]]*\(*[[:space:]]*(true|1[[:space:]]*=[[:space:]]*1|''[^'']*''[[:space:]]*=[[:space:]]*''[^'']*'')'
       or lower(coalesce(v_policy.qual, '') || ' ' || coalesce(v_policy.with_check, '')) ~
         '(^|[[:space:](])or[[:space:]]*\(*[[:space:]]*''[^'']*''[[:space:]]*<>[[:space:]]*''[^'']*''[[:space:]]*\)*[[:space:]]*(::boolean)?([[:space:])]|$)' then
      raise exception 'FAIL: permissive policy %.% (%) contains a suspicious OR tautology',
        v_policy.tablename, v_policy.policyname, v_policy.cmd;
    end if;
  end loop;

  -- Ensure the three HR/Admin-only document read policies do not include Super Admin.
  if exists (
    select 1 from pg_policies
     where (schemaname, policyname) in (
       ('public', 'NMS HR read hospital documents'),
       ('storage', 'NMS HR view hospital documents')
     )
       and lower(coalesce(qual, '') || ' ' || coalesce(with_check, '')) like '%super_admin%'
  ) then
    raise exception 'FAIL: an HR/Admin document policy still names Super Admin';
  end if;

  -- SECURITY DEFINER attendance and ward-lookup RPCs bypass table RLS.
  -- Their companion candidate migration is a required part of this release.
  v_attendance_check_in_definition := pg_get_functiondef(
    'public.nms_attendance_check_in(text, double precision, double precision, double precision, text, text, text, text)'::regprocedure
  );
  v_attendance_check_out_definition := pg_get_functiondef(
    'public.nms_attendance_check_out(double precision, double precision, double precision, text)'::regprocedure
  );
  v_primary_ward_definition := pg_get_functiondef('public.nms_get_my_primary_ward()'::regprocedure);

  if position('nms_role() is distinct from ''staff_nurse''' in lower(v_attendance_check_in_definition)) = 0
     or position('nms_role() is distinct from ''staff_nurse''' in lower(v_attendance_check_out_definition)) = 0
     or position('nms_role() = ''staff_nurse''' in lower(v_primary_ward_definition)) = 0 then
    raise exception 'FAIL: a SECURITY DEFINER attendance/ward RPC is not restricted to Staff Nurse';
  end if;

  if position('nms_role() is distinct from ''staff_nurse''' in lower(v_attendance_check_in_definition))
       > position('from public.nursing_staff' in lower(v_attendance_check_in_definition))
     or position('nms_role() is distinct from ''staff_nurse''' in lower(v_attendance_check_out_definition))
       > position('from public.nursing_staff' in lower(v_attendance_check_out_definition)) then
    raise exception 'FAIL: attendance role guard must run before staff lookup';
  end if;

  -- Handover access helper must remain Staff Nurse-only; it must never
  -- become an alternate Super Admin path to handover records.
  if lower(pg_get_functiondef('public.nms_handover_can_access(uuid, uuid, date)'::regprocedure))
       not like '%nms_role()=''staff_nurse''%' then
    raise exception 'FAIL: handover access helper is not restricted to Staff Nurse';
  end if;

  if exists (
    select 1
      from pg_policies
     where schemaname = 'public'
       and tablename = 'patients'
       and cmd in ('SELECT', 'ALL')
       and (
         lower(coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '(^|[^!<>])=[[:space:]]*''super_admin'''
         or lower(coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ 'any.*super_admin'
         or lower(coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '[[:space:]]in.*super_admin'
       )
  ) then
    raise exception 'FAIL: a patient policy still grants Super Admin row access';
  end if;

  if exists (
    select 1
      from pg_policies
     where schemaname = 'public'
       and tablename = 'staff_documents'
       and cmd in ('SELECT', 'ALL')
       and (
         lower(coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '(^|[^!<>])=[[:space:]]*''super_admin'''
         or lower(coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ 'any.*super_admin'
         or lower(coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '[[:space:]]in.*super_admin'
       )
  ) then
    raise exception 'FAIL: a staff document policy still grants Super Admin row access';
  end if;

  if exists (
    select 1
      from pg_policies
     where schemaname = 'storage'
       and tablename = 'objects'
       and (
         lower(coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '(^|[^!<>])=[[:space:]]*''super_admin'''
         or lower(coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ 'any.*super_admin'
         or lower(coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '[[:space:]]in.*super_admin'
       )
  ) then
    raise exception 'FAIL: a Storage policy still grants Super Admin file access';
  end if;

  foreach v_table in array array[
    'patients',
    'admissions',
    'nursing_staff',
    'staff_attendance',
    'staff_documents',
    'staff_employment_history',
    'duty_rosters',
    'nursing_staff_ward_assignments',
    'nursing_patient_assignments'
  ] loop
    if not exists (
      select 1
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public'
         and c.relname = v_table
         and c.relrowsecurity
    ) then
      raise exception 'FAIL: RLS is not enabled on public.%', v_table;
    end if;
  end loop;

  raise notice 'PASS: aggregate contract/grants, helper roles, 21 policy exclusions, SECURITY DEFINER attendance guards, sensitive policies, and RLS table coverage validated.';
end;
$validation$;

-- Manual authenticated JWT tests are still mandatory on staging:
-- 1. Super Admin: direct SELECT returns zero rows/permission denied for each
--    operational table above and for audit_logs, profiles (other users),
--    hospitals, departments, wards, nursing beds/buildings/floors/rooms,
--    shifts, handover tables and Storage object listings/downloads.
-- 2. Super Admin: INSERT/UPDATE/DELETE and operational RPCs are denied.
-- 3. Super Admin: aggregate RPC succeeds only for its active assigned hospital.
-- 4. HR Manager/Hospital Admin: their approved staff/document/attendance
--    workflows still work; no new patient-row access is granted.
-- 5. Nursing leadership, Ward Incharge and Staff Nurse retain their exact
--    assigned-ward / linked-staff scopes in both hospitals.
-- 6. Repeat all tests with a second hospital's identifiers to prove isolation.
