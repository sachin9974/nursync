-- DESIGN DRAFT ONLY — DO NOT APPLY TO PRODUCTION WITHOUT STAGING TESTS.
-- Super Admin aggregate-only access. This file is intentionally outside supabase/migrations.

begin;

create or replace function public.nms_super_admin_aggregate_summary(
  p_day_start timestamptz,
  p_day_end timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_hospital_id uuid;
  v_patient_total bigint;
  v_staff_total bigint;
  v_today_present bigint;
  v_currently_working bigint;
  v_pending_approval bigint;
  v_completed_shifts bigint;
  v_department_patient_counts jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_day_start is null
     or p_day_end is null
     or p_day_start > now()
     or p_day_end <= p_day_start
     or p_day_end > p_day_start + interval '26 hours' then
    raise exception 'Invalid reporting window' using errcode = '22023';
  end if;

  select p.hospital_id
    into v_hospital_id
    from public.profiles as p
   where p.id = auth.uid()
     and p.role = 'super_admin'
     and p.is_active is true;

  if not found or v_hospital_id is null then
    raise exception 'Active assigned Super Admin profile required' using errcode = '42501';
  end if;

  select count(*)::bigint
    into v_patient_total
    from public.patients as p
   where p.hospital_id = v_hospital_id;

  -- Staff total means active nursing employees; null legacy status is treated as active.
  select count(*)::bigint
    into v_staff_total
    from public.nursing_staff as ns
   where ns.hospital_id = v_hospital_id
     and coalesce(ns.employment_status, 'active') = 'active';

  -- Count staff whose attendance overlaps the local calendar day,
  -- including night shifts that began the previous evening.
  select count(distinct sa.nursing_staff_id)::bigint
    into v_today_present
    from public.staff_attendance as sa
   where sa.hospital_id = v_hospital_id
     and sa.check_in_at >= p_day_start - interval '26 hours'
     and sa.check_in_at < p_day_end
     and sa.check_in_at <= now()
     and (
       sa.check_out_at is null
       or (sa.check_out_at > p_day_start and sa.check_out_at <= now())
     );

  select count(distinct sa.nursing_staff_id)::bigint
    into v_currently_working
    from public.staff_attendance as sa
   where sa.hospital_id = v_hospital_id
     -- Include overnight shifts that started on the previous calendar day.
     and sa.check_in_at >= p_day_start - interval '26 hours'
     and sa.check_in_at < p_day_end
     and sa.check_in_at <= now()
     and sa.check_out_at is null;

  select count(*)::bigint
    into v_pending_approval
    from public.staff_attendance as sa
   where sa.hospital_id = v_hospital_id
     and sa.approval_status = 'pending'
     and sa.check_out_at is not null;

  -- Attribute a completed shift to the day it was checked out,
  -- so a night shift ending this morning is included.
  select count(*)::bigint
    into v_completed_shifts
    from public.staff_attendance as sa
   where sa.hospital_id = v_hospital_id
     and sa.check_out_at >= p_day_start
     and sa.check_out_at < p_day_end
     and sa.check_out_at <= now();

  -- patient_total is the hospital's complete registered-patient count.
  -- Department breakdown is the current admitted census; include active departments
  -- with zero admitted patients so the breakdown is complete and unambiguous.
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'department_name', grouped.department_name,
               'patient_count', grouped.patient_count
             )
             order by grouped.department_name
           ),
           '[]'::jsonb
         )
    into v_department_patient_counts
    from (
      select d.name as department_name,
             count(distinct a.patient_id)::bigint as patient_count
        from public.departments as d
        left join public.wards as w
          on w.department_id = d.id
         and w.hospital_id = d.hospital_id
        left join public.admissions as a
          on a.ward_id = w.id
         and a.hospital_id = v_hospital_id
         and a.status = 'admitted'
         and a.discharge_date is null
       where d.hospital_id = v_hospital_id
         and d.is_active is true
       group by d.id, d.name
    ) as grouped;

  return jsonb_build_object(
    'patient_total', v_patient_total,
    'nursing_staff_total', v_staff_total,
    'today_present', v_today_present,
    'currently_working', v_currently_working,
    'pending_approval', v_pending_approval,
    'completed_shifts', v_completed_shifts,
    'department_patient_counts', v_department_patient_counts
  );
end;
$function$;

revoke all on function public.nms_super_admin_aggregate_summary(timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function public.nms_super_admin_aggregate_summary(timestamptz, timestamptz)
  to authenticated;

-- Preserve existing manager permissions while removing Super Admin from this helper.
create or replace function public.nms_is_manager()
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(public.nms_role() in (
    'hospital_admin',
    'nursing_superintendent',
    'deputy_superintendent',
    'assistant_nursing_superintendent'
  ), false);
$function$;

-- Preserve clinical-leader permissions while removing Super Admin.
create or replace function public.nms_is_clinical_leader()
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(public.nms_role() in (
    'hospital_admin',
    'nursing_superintendent',
    'deputy_superintendent',
    'assistant_nursing_superintendent'
  ), false);
$function$;

-- Defense in depth: operational and leadership policies explicitly exclude Super Admin.
drop policy if exists "NMS clinical admission insert" on public.admissions;
create policy "NMS clinical admission insert"
  on public.admissions for insert to authenticated
  with check (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_clinical_leader())
  );

drop policy if exists "NMS clinical admission read" on public.admissions;
create policy "NMS clinical admission read"
  on public.admissions for select to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_clinical_leader())
  );

drop policy if exists "NMS clinical admission update" on public.admissions;
create policy "NMS clinical admission update"
  on public.admissions for update to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_clinical_leader())
  )
  with check (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_clinical_leader())
  );

drop policy if exists "NMS read audit logs" on public.audit_logs;
create policy "NMS read audit logs"
  on public.audit_logs for select to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_manager())
  );

drop policy if exists "NMS managers read hospital attendance" on public.staff_attendance;
create policy "NMS managers read hospital attendance"
  on public.staff_attendance for select to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_manager())
  );

drop policy if exists "NMS read staff employment history" on public.staff_employment_history;
create policy "NMS read staff employment history"
  on public.staff_employment_history for select to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_manager())
  );

drop policy if exists "NMS read permitted profiles" on public.profiles;
create policy "NMS read permitted profiles"
  on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or (
      hospital_id = (select public.nms_hospital_id())
      and (select public.nms_role()) <> 'super_admin'
      and (select public.nms_is_manager())
    )
  );

drop policy if exists "NMS manage roster" on public.duty_rosters;
create policy "NMS manage roster"
  on public.duty_rosters for all to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  )
  with check (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  );

drop policy if exists "NMS managers update own hospital location" on public.hospitals;
create policy "NMS managers update own hospital location"
  on public.hospitals for update to authenticated
  using (
    id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  )
  with check (
    id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  );

drop policy if exists "NMS manage nursing beds" on public.nursing_beds;
create policy "NMS manage nursing beds"
  on public.nursing_beds for all to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  )
  with check (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  );

drop policy if exists "NMS manage nursing buildings" on public.nursing_buildings;
create policy "NMS manage nursing buildings"
  on public.nursing_buildings for all to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  )
  with check (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  );

drop policy if exists "NMS manage nursing floors" on public.nursing_floors;
create policy "NMS manage nursing floors"
  on public.nursing_floors for all to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  )
  with check (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  );

drop policy if exists "NMS manage nursing rooms" on public.nursing_rooms;
create policy "NMS manage nursing rooms"
  on public.nursing_rooms for all to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  )
  with check (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  );

drop policy if exists "NMS manage staff" on public.nursing_staff;
create policy "NMS manage staff"
  on public.nursing_staff for all to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  )
  with check (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  );

drop policy if exists "NMS managers manage nursing staff ward assignments" on public.nursing_staff_ward_assignments;
create policy "NMS managers manage nursing staff ward assignments"
  on public.nursing_staff_ward_assignments for all to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  )
  with check (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  );

drop policy if exists "NMS manage shifts" on public.shifts;
create policy "NMS manage shifts"
  on public.shifts for all to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  )
  with check (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
  );

drop policy if exists "NMS insert staff employment history" on public.staff_employment_history;
create policy "NMS insert staff employment history"
  on public.staff_employment_history for insert to authenticated
  with check (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (select public.nms_is_operational_manager())
    and changed_by = (select auth.uid())
  );

-- Remove explicit row-level Super Admin access to patient records.
drop policy if exists "NMS super admin read assigned hospital patients"
  on public.patients;

-- Keep hospital HR access, but exclude Super Admin from individual documents.
drop policy if exists "NMS HR read hospital documents"
  on public.staff_documents;
create policy "NMS HR read hospital documents"
  on public.staff_documents
  for select
  to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) = any (array['hr_manager'::text, 'hospital_admin'::text])
  );

-- Explicitly close self-record policy paths for Super Admin.
-- Other roles retain their existing own-record / assigned-record behavior.
drop policy if exists "NMS read own roster" on public.duty_rosters;
create policy "NMS read own roster"
  on public.duty_rosters
  for select
  to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (
      (select public.nms_is_manager())
      or exists (
        select 1
          from public.nursing_staff ns
         where ns.id = duty_rosters.staff_id
           and ns.user_id = (select auth.uid())
           and ns.hospital_id = duty_rosters.hospital_id
      )
    )
  );

drop policy if exists "NMS read staff" on public.nursing_staff;
create policy "NMS read staff"
  on public.nursing_staff
  for select
  to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (
      user_id = (select auth.uid())
      or (select public.nms_is_manager())
    )
  );

drop policy if exists "NMS staff read own attendance" on public.staff_attendance;
create policy "NMS staff read own attendance"
  on public.staff_attendance
  for select
  to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and exists (
      select 1
        from public.nursing_staff ns
       where ns.id = staff_attendance.nursing_staff_id
         and ns.hospital_id = staff_attendance.hospital_id
         and ns.user_id = (select auth.uid())
    )
  );

drop policy if exists "NMS read scoped nursing staff ward assignments"
  on public.nursing_staff_ward_assignments;
create policy "NMS read scoped nursing staff ward assignments"
  on public.nursing_staff_ward_assignments
  for select
  to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (
      (select public.nms_is_manager())
      or public.nms_can_read_staff_ward_assignment(nursing_staff_id, ward_id, hospital_id)
    )
  );

drop policy if exists "NMS staff read own documents" on public.staff_documents;
create policy "NMS staff read own documents"
  on public.staff_documents
  for select
  to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and exists (
      select 1
        from public.nursing_staff ns
       where ns.id = staff_documents.staff_id
         and ns.user_id = (select auth.uid())
         and ns.hospital_id = staff_documents.hospital_id
    )
  );

drop policy if exists "NMS staff upload own documents" on public.staff_documents;
create policy "NMS staff upload own documents"
  on public.staff_documents
  for insert
  to authenticated
  with check (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and verification_status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
    and review_remarks is null
    and exists (
      select 1
        from public.nursing_staff ns
       where ns.id = staff_documents.staff_id
         and ns.user_id = (select auth.uid())
         and ns.hospital_id = staff_documents.hospital_id
    )
  );

drop policy if exists "NMS incharge ward assignments read"
  on public.nursing_incharge_ward_assignments;
create policy "NMS incharge ward assignments read"
  on public.nursing_incharge_ward_assignments
  for select
  to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and (
      (select public.nms_role()) = 'nursing_superintendent'
      or nursing_incharge_id = (select auth.uid())
    )
  );

drop policy if exists "Staff Nurse reads own patient assignments"
  on public.nursing_patient_assignments;
create policy "Staff Nurse reads own patient assignments"
  on public.nursing_patient_assignments
  for select
  to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
    and exists (
      select 1
        from public.nursing_staff ns
       where ns.id = nursing_patient_assignments.nursing_staff_id
         and ns.hospital_id = nursing_patient_assignments.hospital_id
         and ns.user_id = (select auth.uid())
    )
  );

-- Block broad hospital/structure/reference reads for Super Admin.
-- The aggregate RPC remains the only operational data path.
drop policy if exists "NMS read own hospital" on public.hospitals;
create policy "NMS read own hospital"
  on public.hospitals
  for select
  to authenticated
  using (
    id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
  );

drop policy if exists "NMS read departments" on public.departments;
create policy "NMS read departments"
  on public.departments
  for select
  to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
  );

drop policy if exists "NMS read wards" on public.wards;
create policy "NMS read wards"
  on public.wards
  for select
  to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
  );

drop policy if exists "NMS read nursing beds" on public.nursing_beds;
create policy "NMS read nursing beds"
  on public.nursing_beds
  for select
  to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
  );

drop policy if exists "NMS read nursing buildings" on public.nursing_buildings;
create policy "NMS read nursing buildings"
  on public.nursing_buildings
  for select
  to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
  );

drop policy if exists "NMS read nursing floors" on public.nursing_floors;
create policy "NMS read nursing floors"
  on public.nursing_floors
  for select
  to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
  );

drop policy if exists "NMS read nursing rooms" on public.nursing_rooms;
create policy "NMS read nursing rooms"
  on public.nursing_rooms
  for select
  to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
  );

drop policy if exists "NMS read shifts" on public.shifts;
create policy "NMS read shifts"
  on public.shifts
  for select
  to authenticated
  using (
    hospital_id = (select public.nms_hospital_id())
    and (select public.nms_role()) <> 'super_admin'
  );

drop policy if exists "NMS authenticated read document types"
  on public.staff_document_types;
create policy "NMS authenticated read document types"
  on public.staff_document_types
  for select
  to authenticated
  using (
    is_active = true
    and (select public.nms_role()) <> 'super_admin'
  );

-- Storage RLS must enforce the same aggregate-only boundary.
drop policy if exists "NMS HR view hospital documents" on storage.objects;
create policy "NMS HR view hospital documents"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'staff-documents'
    and (storage.foldername(name))[1] = (select public.nms_hospital_id())::text
    and (select public.nms_role()) = any (array['hr_manager'::text, 'hospital_admin'::text])
  );

drop policy if exists "NMS staff view own documents" on storage.objects;
create policy "NMS staff view own documents"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'staff-documents'
    and (storage.foldername(name))[1] = (select public.nms_hospital_id())::text
    and (select public.nms_role()) <> 'super_admin'
    and exists (
      select 1 from public.nursing_staff ns
       where ns.id::text = (storage.foldername(objects.name))[2]
         and ns.hospital_id = (select public.nms_hospital_id())
         and ns.user_id = (select auth.uid())
    )
  );


drop policy if exists "NMS authorized users view attendance photos" on storage.objects;
create policy "NMS authorized users view attendance photos"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'attendance-photos'
    and (select public.nms_role()) <> 'super_admin'
    and (
      exists (
        select 1 from public.nursing_staff ns
         where ns.user_id = (select auth.uid())
           and ns.id::text = (storage.foldername(objects.name))[2]
           and ns.hospital_id::text = (storage.foldername(objects.name))[1]
      )
      or (
        (storage.foldername(name))[1] = (select public.nms_hospital_id())::text
        and (select public.nms_is_manager())
      )
    )
  );

drop policy if exists "NMS authorized users view staff photos" on storage.objects;
create policy "NMS authorized users view staff photos"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'staff-photos'
    and (select public.nms_role()) <> 'super_admin'
    and (
      exists (
        select 1 from public.nursing_staff ns
         where ns.user_id = (select auth.uid())
           and ns.id::text = (storage.foldername(objects.name))[2]
           and ns.hospital_id::text = (storage.foldername(objects.name))[1]
      )
      or (
        (storage.foldername(name))[1] = (select public.nms_hospital_id())::text
        and (select public.nms_is_manager())
      )
    )
  );

drop policy if exists "NMS staff upload own attendance photos" on storage.objects;
create policy "NMS staff upload own attendance photos"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'attendance-photos'
    and (select public.nms_role()) <> 'super_admin'
    and exists (
      select 1 from public.nursing_staff ns
       where ns.user_id = (select auth.uid())
         and ns.id::text = (storage.foldername(objects.name))[2]
         and ns.hospital_id::text = (storage.foldername(objects.name))[1]
         and coalesce(ns.employment_status, 'active') = 'active'
    )
  );

drop policy if exists "NMS staff upload own documents" on storage.objects;
create policy "NMS staff upload own documents"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'staff-documents'
    and (storage.foldername(name))[1] = (select public.nms_hospital_id())::text
    and (select public.nms_role()) <> 'super_admin'
    and exists (
      select 1 from public.nursing_staff ns
       where ns.id::text = (storage.foldername(objects.name))[2]
         and ns.hospital_id = (select public.nms_hospital_id())
         and ns.user_id = (select auth.uid())
    )
  );

drop policy if exists "NMS staff upload own profile photos" on storage.objects;
create policy "NMS staff upload own profile photos"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'staff-photos'
    and (select public.nms_role()) <> 'super_admin'
    and exists (
      select 1 from public.nursing_staff ns
       where ns.user_id = (select auth.uid())
         and ns.id::text = (storage.foldername(objects.name))[2]
         and ns.hospital_id::text = (storage.foldername(objects.name))[1]
         and coalesce(ns.employment_status, 'active') = 'active'
    )
  );


-- Final policy-surface guard: preserve each policy's existing predicate and role
-- scope, while explicitly excluding authenticated Super Admin sessions.
-- The auth.uid() IS NULL branch preserves any existing anonymous/public reads.
do $policy_guard$
declare
  v_policy record;
  v_roles text;
  v_using text;
  v_check text;
begin
  for v_policy in
    select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
      from pg_policies
     where schemaname in ('public', 'storage')
       and (schemaname = 'storage' or tablename <> 'profiles')
       and (roles @> array['authenticated']::name[] or roles @> array['public']::name[])
       and lower(coalesce(qual, '') || ' ' || coalesce(with_check, '')) not like '%super_admin%'
  loop
    select string_agg(quote_ident(role_name::text), ', ')
      into v_roles
      from unnest(v_policy.roles) as role_name;

    v_using := case
      when v_policy.qual is null then ''
      else format(
        ' USING ((%s) AND (auth.uid() IS NULL OR (SELECT public.nms_role()) <> %L))',
        v_policy.qual,
        'super_admin'
      )
    end;

    v_check := case
      when v_policy.with_check is null then ''
      else format(
        ' WITH CHECK ((%s) AND (auth.uid() IS NULL OR (SELECT public.nms_role()) <> %L))',
        v_policy.with_check,
        'super_admin'
      )
    end;

    execute format('DROP POLICY %I ON %I.%I',
      v_policy.policyname, v_policy.schemaname, v_policy.tablename);

    execute format(
      'CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s%s%s',
      v_policy.policyname,
      v_policy.schemaname,
      v_policy.tablename,
      lower(v_policy.permissive),
      v_policy.cmd,
      v_roles,
      v_using,
      v_check
    );
  end loop;
end;
$policy_guard$;

commit;

-- Required validation before this draft is promoted into supabase/migrations:
-- 1. Confirm all 10 nms_is_manager() and 3 nms_is_clinical_leader() policy paths
--    preserve the intended non-Super-Admin role behavior.
-- 2. Direct REST reads by Super Admin must return no rows/permission denied for
--    patients, nursing_staff, staff_attendance, audit_logs, duty_rosters,
--    nursing_staff_ward_assignments, nursing_incharge_ward_assignments,
--    nursing_patient_assignments, nursing_incharge_ward_assignments,
--    staff_employment_history, staff_documents, admissions, hospitals,
--    departments, wards, nursing_beds, buildings, floors, rooms, shifts,
--    document types and all nursing handover tables and storage.objects buckets. Own profile SELECT remains
--    necessary for session bootstrap; no other profile rows may be visible.
-- 3. Direct writes by Super Admin to admissions and all operational tables must fail.
-- 4. RPC must fail for every non-Super-Admin role and for inactive/unassigned profiles.
-- 5. RPC must not accept a caller-supplied hospital ID; test two separate hospitals.
-- 6. All eight roles must pass the role regression matrix before production deployment.
