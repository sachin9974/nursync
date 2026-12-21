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
  v_department_total bigint;
  v_department_patient_counts jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_day_start is null
     or p_day_end is null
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

  select count(*)::bigint
    into v_staff_total
    from public.nursing_staff as ns
   where ns.hospital_id = v_hospital_id;

  select count(distinct sa.nursing_staff_id)::bigint
    into v_today_present
    from public.staff_attendance as sa
   where sa.hospital_id = v_hospital_id
     and sa.check_in_at >= p_day_start
     and sa.check_in_at < p_day_end;

  select count(distinct sa.nursing_staff_id)::bigint
    into v_currently_working
    from public.staff_attendance as sa
   where sa.hospital_id = v_hospital_id
     -- Include overnight shifts that started on the previous calendar day.
     and sa.check_in_at >= p_day_start - interval '26 hours'
     and sa.check_in_at < p_day_end
     and sa.check_out_at is null;

  select count(*)::bigint
    into v_pending_approval
    from public.staff_attendance as sa
   where sa.hospital_id = v_hospital_id
     and sa.approval_status = 'pending'
     and sa.check_out_at is not null;

  select count(*)::bigint
    into v_completed_shifts
    from public.staff_attendance as sa
   where sa.hospital_id = v_hospital_id
     and sa.check_in_at >= p_day_start
     and sa.check_in_at < p_day_end
     and sa.check_out_at is not null;

  select count(*)::bigint
    into v_department_total
    from public.departments as d
   where d.hospital_id = v_hospital_id;

  -- Only current admitted-patient counts are grouped by department.
  -- Patients without an active admission/ward link are not guessed into a department.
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
        from public.admissions as a
        join public.wards as w
          on w.id = a.ward_id
         and w.hospital_id = v_hospital_id
        join public.departments as d
          on d.id = w.department_id
         and d.hospital_id = v_hospital_id
       where a.hospital_id = v_hospital_id
         and a.status = 'admitted'
         and a.discharge_date is null
       group by d.id, d.name
    ) as grouped;

  return jsonb_build_object(
    'patient_total', v_patient_total,
    'nursing_staff_total', v_staff_total,
    'today_present', v_today_present,
    'currently_working', v_currently_working,
    'pending_approval', v_pending_approval,
    'completed_shifts', v_completed_shifts,
    'department_total', v_department_total,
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
    'nursing_supervisor'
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
    'nursing_supervisor'
  ), false);
$function$;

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

commit;

-- Required validation before this draft is promoted into supabase/migrations:
-- 1. Confirm all 7 nms_is_manager() and 3 nms_is_clinical_leader() policy paths
--    preserve the intended non-Super-Admin role behavior.
-- 2. Direct REST reads by Super Admin must return no rows/permission denied for
--    patients, nursing_staff, profiles (except own profile), staff_attendance,
--    audit_logs, duty_rosters, nursing_staff_ward_assignments,
--    staff_employment_history, staff_documents and admissions.
-- 3. Direct writes by Super Admin to admissions and all operational tables must fail.
-- 4. RPC must fail for every non-Super-Admin role and for inactive/unassigned profiles.
-- 5. RPC must not accept a caller-supplied hospital ID; test two separate hospitals.
-- 6. All eight roles must pass the role regression matrix before production deployment.
