-- NurSync: hospital-scoped patient-data purge
-- GitHub migration source only. Do NOT apply to production without explicit approval.
-- Deletes patient profiles, admissions, patient assignments and patient-specific
-- handover rows/acknowledgements/alerts. Ward-level handover records are preserved.
-- No standalone vitals or medication tables exist in the audited current schema;
-- clinical handover data is stored in nursing_handover_patients.clinical_data JSONB.

create or replace function public.nms_preview_patient_data_purge()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_profile record;
  v_hospital_name text;
begin
  select id, hospital_id, role, is_active into v_profile
  from public.profiles where id = auth.uid();

  if v_profile.id is null or v_profile.is_active is distinct from true
     or v_profile.role <> 'hospital_admin' or v_profile.hospital_id is null then
    raise exception 'Only an active Hospital Admin can preview patient-data deletion.';
  end if;

  select hospital_name into v_hospital_name
  from public.hospitals where id = v_profile.hospital_id;

  return jsonb_build_object(
    'hospital_id', v_profile.hospital_id,
    'hospital_name', v_hospital_name,
    'patient_count', (select count(*) from public.patients where hospital_id = v_profile.hospital_id),
    'admission_count', (select count(*) from public.admissions where hospital_id = v_profile.hospital_id),
    'assignment_count', (select count(*) from public.nursing_patient_assignments where hospital_id = v_profile.hospital_id),
    'handover_patient_count', (select count(*) from public.nursing_handover_patients where hospital_id = v_profile.hospital_id),
    'acknowledgement_count', (select count(*) from public.nursing_handover_acknowledgements where hospital_id = v_profile.hospital_id and scope_type = 'patient'),
    'patient_alert_count', (select count(*) from public.nursing_handover_alerts where hospital_id = v_profile.hospital_id and handover_patient_id is not null)
  );
end;
$$;

create or replace function public.nms_delete_all_patient_data(
  p_hospital_name text,
  p_confirmation_phrase text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_profile record;
  v_hospital_name text;
  v_admission_ids uuid[] := '{}'::uuid[];
  v_handover_patient_ids uuid[] := '{}'::uuid[];
  v_alert_ids uuid[] := '{}'::uuid[];
  v_patient_count bigint := 0;
  v_admission_count bigint := 0;
  v_assignment_count bigint := 0;
  v_handover_patient_count bigint := 0;
  v_acknowledgement_count bigint := 0;
  v_patient_alert_count bigint := 0;
begin
  select id, hospital_id, role, is_active into v_profile
  from public.profiles where id = auth.uid();

  if v_profile.id is null or v_profile.is_active is distinct from true
     or v_profile.role <> 'hospital_admin' or v_profile.hospital_id is null then
    raise exception 'Only an active Hospital Admin can delete patient data.';
  end if;

  select hospital_name into v_hospital_name
  from public.hospitals where id = v_profile.hospital_id;

  if p_hospital_name is distinct from v_hospital_name
     or p_confirmation_phrase is distinct from 'DELETE ALL PATIENT DATA' then
    raise exception 'Hospital name or deletion confirmation phrase did not match.';
  end if;

  select coalesce(array_agg(id), '{}'::uuid[]) into v_admission_ids
  from public.admissions where hospital_id = v_profile.hospital_id;

  select coalesce(array_agg(id), '{}'::uuid[]) into v_handover_patient_ids
  from public.nursing_handover_patients
  where hospital_id = v_profile.hospital_id and admission_id = any(v_admission_ids);

  with deleted as (
    delete from public.nursing_handover_alerts
    where hospital_id = v_profile.hospital_id
      and handover_patient_id = any(v_handover_patient_ids)
    returning id
  )
  select coalesce(array_agg(id), '{}'::uuid[]), count(*)
    into v_alert_ids, v_patient_alert_count from deleted;

  delete from public.nursing_handover_events
  where hospital_id = v_profile.hospital_id
    and ((scope_type = 'patient' and target_id = any(v_handover_patient_ids))
      or (scope_type = 'alert' and target_id = any(v_alert_ids)));

  delete from public.nursing_handover_acknowledgements
  where hospital_id = v_profile.hospital_id
    and handover_patient_id = any(v_handover_patient_ids);
  get diagnostics v_acknowledgement_count = row_count;

  delete from public.nursing_handover_patients
  where hospital_id = v_profile.hospital_id and admission_id = any(v_admission_ids);
  get diagnostics v_handover_patient_count = row_count;

  delete from public.nursing_patient_assignments
  where hospital_id = v_profile.hospital_id and admission_id = any(v_admission_ids);
  get diagnostics v_assignment_count = row_count;

  delete from public.admissions
  where hospital_id = v_profile.hospital_id;
  get diagnostics v_admission_count = row_count;

  delete from public.patients
  where hospital_id = v_profile.hospital_id;
  get diagnostics v_patient_count = row_count;

  return jsonb_build_object(
    'completed', true,
    'hospital_id', v_profile.hospital_id,
    'hospital_name', v_hospital_name,
    'patient_count', v_patient_count,
    'admission_count', v_admission_count,
    'assignment_count', v_assignment_count,
    'handover_patient_count', v_handover_patient_count,
    'acknowledgement_count', v_acknowledgement_count,
    'patient_alert_count', v_patient_alert_count
  );
end;
$$;

revoke all on function public.nms_preview_patient_data_purge() from public, anon;
revoke all on function public.nms_delete_all_patient_data(text, text) from public, anon;
grant execute on function public.nms_preview_patient_data_purge() to authenticated;
grant execute on function public.nms_delete_all_patient_data(text, text) to authenticated;
