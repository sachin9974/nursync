-- A handover acknowledgement, its detail status, and the parent handover
-- status must commit together. The caller identity is derived from auth.uid().
CREATE UNIQUE INDEX IF NOT EXISTS nursing_handover_one_ward_ack_per_handover
  ON public.nursing_handover_acknowledgements (handover_id)
  WHERE scope_type = 'ward';

CREATE OR REPLACE FUNCTION public.nms_acknowledge_nursing_handover(
  p_handover_id uuid,
  p_scope_type text,
  p_handover_patient_id uuid,
  p_read_back text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile record;
  v_staff record;
  v_staff_count integer;
  v_handover record;
  v_patient_id uuid;
  v_patient_count bigint;
  v_patient_ack_count bigint;
  v_has_ward_ack boolean;
  v_ack_id uuid;
  v_new_status text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_scope_type IS NULL OR p_scope_type NOT IN ('patient', 'ward')
     OR pg_catalog.btrim(COALESCE(p_read_back, '')) = '' THEN
    RAISE EXCEPTION 'Valid acknowledgement scope and read-back are required'
      USING ERRCODE = '22023';
  END IF;
  IF (p_scope_type = 'patient' AND p_handover_patient_id IS NULL)
     OR (p_scope_type = 'ward' AND p_handover_patient_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Acknowledgement target does not match its scope'
      USING ERRCODE = '22023';
  END IF;

  SELECT id, hospital_id, role, is_active
    INTO v_profile
    FROM public.profiles
   WHERE id = v_user_id
   FOR SHARE;

  IF NOT FOUND OR v_profile.role IS DISTINCT FROM 'staff_nurse'
     OR v_profile.is_active IS DISTINCT FROM true
     OR v_profile.hospital_id IS NULL THEN
    RAISE EXCEPTION 'Active Staff Nurse profile required' USING ERRCODE = '42501';
  END IF;

  -- Fail closed if the login is linked to zero or multiple active staff rows.
  SELECT pg_catalog.count(*)::integer
    INTO v_staff_count
    FROM public.nursing_staff
   WHERE user_id = v_user_id
     AND hospital_id = v_profile.hospital_id
     AND employment_status = 'active';

  IF v_staff_count <> 1 THEN
    RAISE EXCEPTION 'Exactly one active linked Staff Nurse record is required'
      USING ERRCODE = '42501';
  END IF;

  SELECT id, hospital_id, user_id, employment_status, ward_id
    INTO v_staff
    FROM public.nursing_staff
   WHERE user_id = v_user_id
     AND hospital_id = v_profile.hospital_id
     AND employment_status = 'active'
   FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active linked Staff Nurse record required' USING ERRCODE = '42501';
  END IF;

  SELECT id, hospital_id, ward_id, handover_date, status, outgoing_staff_id
    INTO v_handover
    FROM public.nursing_handovers
   WHERE id = p_handover_id
     AND hospital_id = v_profile.hospital_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Handover not found for this hospital' USING ERRCODE = 'P0002';
  END IF;
  IF v_handover.status NOT IN ('submitted', 'partially_acknowledged') THEN
    RAISE EXCEPTION 'Only submitted incoming handovers can be acknowledged'
      USING ERRCODE = '23514';
  END IF;
  IF v_handover.outgoing_staff_id = v_staff.id THEN
    RAISE EXCEPTION 'You cannot acknowledge your own outgoing handover'
      USING ERRCODE = '42501';
  END IF;

  IF v_staff.ward_id IS DISTINCT FROM v_handover.ward_id
     AND NOT EXISTS (
       SELECT 1
         FROM public.nursing_staff_ward_assignments a
        WHERE a.hospital_id = v_profile.hospital_id
          AND a.nursing_staff_id = v_staff.id
          AND a.ward_id = v_handover.ward_id
          AND a.is_active = true
          AND a.effective_from <= v_handover.handover_date
          AND (a.effective_to IS NULL OR a.effective_to >= v_handover.handover_date)
     )
     AND NOT EXISTS (
       SELECT 1
         FROM public.duty_rosters d
        WHERE d.hospital_id = v_profile.hospital_id
          AND d.staff_id = v_staff.id
          AND d.ward_id = v_handover.ward_id
          AND d.duty_date = v_handover.handover_date
     ) THEN
    RAISE EXCEPTION 'You are not assigned to this ward for the handover date'
      USING ERRCODE = '42501';
  END IF;

  IF p_scope_type = 'patient' THEN
    SELECT id
      INTO v_patient_id
      FROM public.nursing_handover_patients
     WHERE id = p_handover_patient_id
       AND handover_id = v_handover.id
       AND hospital_id = v_profile.hospital_id
     FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Patient acknowledgement must reference a patient in this handover'
        USING ERRCODE = '23503';
    END IF;

    -- A handover row lock serializes acknowledgements for this handover.
    -- Reject duplicate patient acknowledgements before inserting so repeated
    -- clicks/retries cannot inflate the completion count.
    IF EXISTS (
      SELECT 1
        FROM public.nursing_handover_acknowledgements
       WHERE handover_id = v_handover.id
         AND hospital_id = v_profile.hospital_id
         AND scope_type = 'patient'
         AND handover_patient_id = v_patient_id
    ) THEN
      RAISE EXCEPTION 'This patient handover has already been acknowledged'
        USING ERRCODE = '23505';
    END IF;
  END IF;

  INSERT INTO public.nursing_handover_acknowledgements (
    handover_id, hospital_id, scope_type, handover_patient_id,
    receiving_staff_id, read_back
  ) VALUES (
    v_handover.id, v_profile.hospital_id, p_scope_type, v_patient_id,
    v_staff.id, pg_catalog.btrim(p_read_back)
  )
  RETURNING id INTO v_ack_id;

  IF p_scope_type = 'patient' THEN
    UPDATE public.nursing_handover_patients
       SET status = 'acknowledged'
     WHERE id = v_patient_id
       AND handover_id = v_handover.id
       AND hospital_id = v_profile.hospital_id;
  ELSE
    UPDATE public.nursing_handover_ward
       SET status = 'acknowledged',
           updated_at = pg_catalog.now()
     WHERE handover_id = v_handover.id
       AND hospital_id = v_profile.hospital_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Ward handover details are missing; acknowledgement was not saved'
        USING ERRCODE = 'P0002';
    END IF;
  END IF;

  SELECT pg_catalog.count(*)
    INTO v_patient_count
    FROM public.nursing_handover_patients
   WHERE handover_id = v_handover.id
     AND hospital_id = v_profile.hospital_id;

  SELECT pg_catalog.count(DISTINCT handover_patient_id)
    INTO v_patient_ack_count
    FROM public.nursing_handover_acknowledgements
   WHERE handover_id = v_handover.id
     AND hospital_id = v_profile.hospital_id
     AND scope_type = 'patient';

  SELECT EXISTS (
    SELECT 1
      FROM public.nursing_handover_acknowledgements
     WHERE handover_id = v_handover.id
       AND hospital_id = v_profile.hospital_id
       AND scope_type = 'ward'
  ) INTO v_has_ward_ack;

  v_new_status := CASE
    WHEN v_patient_count > 0
     AND v_patient_ack_count = v_patient_count
     AND v_has_ward_ack THEN 'completed'
    ELSE 'partially_acknowledged'
  END;

  UPDATE public.nursing_handovers
     SET status = v_new_status
   WHERE id = v_handover.id
     AND hospital_id = v_profile.hospital_id;

  RETURN v_new_status;
END;
$function$;

REVOKE ALL ON FUNCTION public.nms_acknowledge_nursing_handover(uuid, text, uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nms_acknowledge_nursing_handover(uuid, text, uuid, text)
  TO authenticated;
