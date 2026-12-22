-- Link a reserved temporary Employee ID and the existing Staff Nurse row
-- in one database transaction. The Edge Function performs friendly preflight
-- checks; this SECURITY DEFINER RPC repeats critical invariants under row locks.
CREATE OR REPLACE FUNCTION public.nms_link_reserved_employee_id(
  p_reservation_id uuid,
  p_hospital_id uuid,
  p_staff_id uuid,
  p_actor_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor record;
  v_reservation record;
  v_staff record;
  v_staff_profile record;
BEGIN
  SELECT id, hospital_id, role, is_active
    INTO v_actor
    FROM public.profiles
   WHERE id = p_actor_id
     AND hospital_id = p_hospital_id
   FOR SHARE;

  IF NOT FOUND OR v_actor.is_active IS DISTINCT FROM true
     OR v_actor.role NOT IN ('hr_manager', 'hospital_admin') THEN
    RAISE EXCEPTION 'Active HR Manager or Hospital Admin account required'
      USING ERRCODE = '42501';
  END IF;

  SELECT id, hospital_id, temp_employee_id, email, mobile_number,
         status, linked_staff_id
    INTO v_reservation
    FROM public.staff_id_reservations
   WHERE id = p_reservation_id
     AND hospital_id = p_hospital_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reservation not found for this hospital'
      USING ERRCODE = 'P0002';
  END IF;
  IF v_reservation.status IS DISTINCT FROM 'reserved'
     OR v_reservation.linked_staff_id IS NOT NULL THEN
    RAISE EXCEPTION 'Reservation is already linked or is not reserved'
      USING ERRCODE = '23505';
  END IF;
  IF v_reservation.temp_employee_id !~ '^TEMP-NUR-[A-Z0-9]+-[0-9]{2}-[0-9]{4}
  SELECT id, hospital_id, user_id, email, mobile_number, employee_id,
         temp_employee_id, permanent_employee_id, onboarding_status,
         id_assigned_by, full_name
    INTO v_staff
    FROM public.nursing_staff
   WHERE id = p_staff_id
     AND hospital_id = p_hospital_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Staff record not found for this hospital'
      USING ERRCODE = 'P0002';
  END IF;
  IF v_staff.permanent_employee_id IS NOT NULL THEN
    RAISE EXCEPTION 'Staff Nurse already has a permanent Employee ID'
      USING ERRCODE = '23505';
  END IF;
  IF v_staff.onboarding_status NOT IN ('id_assigned', 'profile_in_progress', 'correction_required')
     AND v_staff.onboarding_status IS NOT NULL THEN
    RAISE EXCEPTION 'Staff profile is not eligible for reserved ID linking'
      USING ERRCODE = '23514';
  END IF;
  IF pg_catalog.lower(COALESCE(v_staff.email, ''))
     IS DISTINCT FROM pg_catalog.lower(COALESCE(v_reservation.email, '')) THEN
    RAISE EXCEPTION 'Reservation email does not match the existing Staff Nurse record'
      USING ERRCODE = '23514';
  END IF;
  IF v_staff.mobile_number IS NOT NULL
     AND v_staff.mobile_number IS DISTINCT FROM v_reservation.mobile_number THEN
    RAISE EXCEPTION 'Reservation mobile number does not match the existing Staff Nurse record'
      USING ERRCODE = '23514';
  END IF;
  -- Preserve the existing workflow: the reserved ID replaces the current
  -- temporary/legacy employee_id fields, but never a permanent Employee ID.
  IF v_staff.user_id IS NULL THEN
    RAISE EXCEPTION 'Existing staff record has no linked login account'
      USING ERRCODE = '23514';
  END IF;

  SELECT id, hospital_id, role, is_active
    INTO v_staff_profile
    FROM public.profiles
   WHERE id = v_staff.user_id
   FOR SHARE;

  IF NOT FOUND OR v_staff_profile.is_active IS DISTINCT FROM true
     OR v_staff_profile.role IS DISTINCT FROM 'staff_nurse'
     OR v_staff_profile.hospital_id IS DISTINCT FROM p_hospital_id THEN
    RAISE EXCEPTION 'Matched account is not an active Staff Nurse in this hospital'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.nursing_staff other_staff
     WHERE other_staff.hospital_id = p_hospital_id
       AND other_staff.id <> v_staff.id
       AND (
         other_staff.employee_id = v_reservation.temp_employee_id
         OR other_staff.temp_employee_id = v_reservation.temp_employee_id
         OR other_staff.permanent_employee_id = v_reservation.temp_employee_id
       )
  ) THEN
    RAISE EXCEPTION 'Temporary Employee ID is already assigned to another staff record'
      USING ERRCODE = '23505';
  END IF;

  UPDATE public.nursing_staff
     SET employee_id = v_reservation.temp_employee_id,
         temp_employee_id = v_reservation.temp_employee_id,
         mobile_number = v_reservation.mobile_number,
         onboarding_status = COALESCE(onboarding_status, 'id_assigned'),
         id_assigned_by = COALESCE(id_assigned_by, p_actor_id),
         updated_at = pg_catalog.now()
   WHERE id = v_staff.id
     AND hospital_id = p_hospital_id;

  UPDATE public.staff_id_reservations
     SET linked_staff_id = v_staff.id,
         updated_at = pg_catalog.now()
   WHERE id = v_reservation.id
     AND hospital_id = p_hospital_id
     AND linked_staff_id IS NULL
     AND status = 'reserved';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reservation was concurrently linked; no changes were committed'
      USING ERRCODE = '40001';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'staff_id', v_staff.id,
    'staff_name', v_staff.full_name,
    'temp_employee_id', v_reservation.temp_employee_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.nms_link_reserved_employee_id(uuid, uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nms_link_reserved_employee_id(uuid, uuid, uuid, uuid)
  TO service_role;
 THEN
    RAISE EXCEPTION 'Reservation contains an invalid Temporary Employee ID'
      USING ERRCODE = '23514';
  END IF;

  SELECT id, hospital_id, user_id, email, mobile_number, employee_id,
         temp_employee_id, permanent_employee_id, onboarding_status,
         id_assigned_by, full_name
    INTO v_staff
    FROM public.nursing_staff
   WHERE id = p_staff_id
     AND hospital_id = p_hospital_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Staff record not found for this hospital'
      USING ERRCODE = 'P0002';
  END IF;
  IF v_staff.permanent_employee_id IS NOT NULL THEN
    RAISE EXCEPTION 'Staff Nurse already has a permanent Employee ID'
      USING ERRCODE = '23505';
  END IF;
  IF v_staff.onboarding_status NOT IN ('id_assigned', 'profile_in_progress', 'correction_required')
     AND v_staff.onboarding_status IS NOT NULL THEN
    RAISE EXCEPTION 'Staff profile is not eligible for reserved ID linking'
      USING ERRCODE = '23514';
  END IF;
  IF pg_catalog.lower(COALESCE(v_staff.email, ''))
     IS DISTINCT FROM pg_catalog.lower(COALESCE(v_reservation.email, '')) THEN
    RAISE EXCEPTION 'Reservation email does not match the existing Staff Nurse record'
      USING ERRCODE = '23514';
  END IF;
  IF v_staff.mobile_number IS NOT NULL
     AND v_staff.mobile_number IS DISTINCT FROM v_reservation.mobile_number THEN
    RAISE EXCEPTION 'Reservation mobile number does not match the existing Staff Nurse record'
      USING ERRCODE = '23514';
  END IF;
  -- Preserve the existing workflow: the reserved ID replaces the current
  -- temporary/legacy employee_id fields, but never a permanent Employee ID.
  IF v_staff.user_id IS NULL THEN
    RAISE EXCEPTION 'Existing staff record has no linked login account'
      USING ERRCODE = '23514';
  END IF;

  SELECT id, hospital_id, role, is_active
    INTO v_staff_profile
    FROM public.profiles
   WHERE id = v_staff.user_id
   FOR SHARE;

  IF NOT FOUND OR v_staff_profile.is_active IS DISTINCT FROM true
     OR v_staff_profile.role IS DISTINCT FROM 'staff_nurse'
     OR v_staff_profile.hospital_id IS DISTINCT FROM p_hospital_id THEN
    RAISE EXCEPTION 'Matched account is not an active Staff Nurse in this hospital'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.nursing_staff other_staff
     WHERE other_staff.hospital_id = p_hospital_id
       AND other_staff.id <> v_staff.id
       AND (
         other_staff.employee_id = v_reservation.temp_employee_id
         OR other_staff.temp_employee_id = v_reservation.temp_employee_id
         OR other_staff.permanent_employee_id = v_reservation.temp_employee_id
       )
  ) THEN
    RAISE EXCEPTION 'Temporary Employee ID is already assigned to another staff record'
      USING ERRCODE = '23505';
  END IF;

  UPDATE public.nursing_staff
     SET employee_id = v_reservation.temp_employee_id,
         temp_employee_id = v_reservation.temp_employee_id,
         mobile_number = v_reservation.mobile_number,
         onboarding_status = COALESCE(onboarding_status, 'id_assigned'),
         id_assigned_by = COALESCE(id_assigned_by, p_actor_id),
         updated_at = pg_catalog.now()
   WHERE id = v_staff.id
     AND hospital_id = p_hospital_id;

  UPDATE public.staff_id_reservations
     SET linked_staff_id = v_staff.id,
         updated_at = pg_catalog.now()
   WHERE id = v_reservation.id
     AND hospital_id = p_hospital_id
     AND linked_staff_id IS NULL
     AND status = 'reserved';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reservation was concurrently linked; no changes were committed'
      USING ERRCODE = '40001';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'staff_id', v_staff.id,
    'staff_name', v_staff.full_name,
    'temp_employee_id', v_reservation.temp_employee_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.nms_link_reserved_employee_id(uuid, uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nms_link_reserved_employee_id(uuid, uuid, uuid, uuid)
  TO service_role;
