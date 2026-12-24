-- NurSync: Hospital Admin single-patient deletion.
-- GitHub migration source only. Apply to production only after explicit approval.
-- Removes one patient's profile and linked admission/assignment/patient-handover data.
-- Preserves ward-level/common handover records and all other patients.

create or replace function public.nms_delete_single_patient(
  p_patient_id uuid,
  p_confirmation_patient_number text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_profile record;
  v_patient record;
  v_admission_ids uuid[] := '{}'::uuid[];
  v_handover_patient_ids uuid[] := '{}'::uuid[];
  v_alert_ids uuid[] := '{}'::uuid[];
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
    raise exception 'Only an active Hospital Admin can delete a patient.';
  end if;

  select id, patient_number, full_name into v_patient
  from public.patients
  where id = p_patient_id and hospital_id = v_profile.hospital_id
  for update;

  if v_patient.id is null then
    raise exception 'Patient was not found in your hospital.';
  end if;

  if p_confirmation_patient_number is distinct from v_patient.patient_number then
    raise exception 'Patient ID confirmation did not match.';
  end if;

  select coalesce(array_agg(id), '{}'::uuid[]) into v_admission_ids
  from public.admissions
  where hospital_id = v_profile.hospital_id and patient_id = v_patient.id;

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
  where hospital_id = v_profile.hospital_id and patient_id = v_patient.id;
  get diagnostics v_admission_count = row_count;

  delete from public.patients
  where hospital_id = v_profile.hospital_id and id = v_patient.id;

  return jsonb_build_object(
    'completed', true,
    'hospital_id', v_profile.hospital_id,
    'patient_id', v_patient.id,
    'patient_number', v_patient.patient_number,
    'patient_name', v_patient.full_name,
    'patient_count', 1,
    'admission_count', v_admission_count,
    'assignment_count', v_assignment_count,
    'handover_patient_count', v_handover_patient_count,
    'acknowledgement_count', v_acknowledgement_count,
    'patient_alert_count', v_patient_alert_count
  );
end;
$$;

revoke all on function public.nms_delete_single_patient(uuid, text) from public, anon;
grant execute on function public.nms_delete_single_patient(uuid, text) to authenticated;
