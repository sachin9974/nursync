CREATE OR REPLACE FUNCTION public.nms_can_manage_employee_ids(p_hospital_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT COALESCE(
    current_setting('nms.internal_employee_id_assignment', true) = 'on'
    OR auth.role() = 'service_role'
    OR (
      auth.uid() IS NOT NULL
      AND public.nms_role() IN ('hospital_admin', 'hr_manager')
      AND public.nms_hospital_id() = p_hospital_id
    ),
    false
  );
$function$;

CREATE OR REPLACE FUNCTION public.nms_require_verified_docs_before_staff_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_required text[] := ARRAY[
    'identity_document',
    'passport_photo',
    'class_10_certificate',
    'class_12_certificate',
    'qualification_certificate',
    'nursing_marksheet',
    'nursing_registration'
  ];
BEGIN
  IF NEW.onboarding_status = 'approved'
     AND OLD.onboarding_status IS DISTINCT FROM NEW.onboarding_status THEN
    IF COALESCE(NEW.experience_years, 0) > 0 THEN
      v_required := pg_catalog.array_append(v_required, 'experience_certificate');
    END IF;
    IF COALESCE(NEW.previously_employed, false) THEN
      v_required := pg_catalog.array_append(v_required, 'relieving_letter');
    END IF;
    IF EXISTS (
      SELECT 1
      FROM pg_catalog.unnest(v_required) AS req(required_type)
      WHERE (
        SELECT d.verification_status
        FROM public.staff_documents d
        WHERE d.staff_id = NEW.id
          AND d.hospital_id = NEW.hospital_id
          AND d.document_type = req.required_type
        ORDER BY d.uploaded_at DESC, d.id DESC
        LIMIT 1
      ) IS DISTINCT FROM 'verified'
    ) THEN
      RAISE EXCEPTION 'Staff profile cannot be approved until the latest version of every required document is HR-verified';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS nms_require_verified_docs_before_staff_approval ON public.nursing_staff;
CREATE TRIGGER nms_require_verified_docs_before_staff_approval
BEFORE UPDATE OF onboarding_status ON public.nursing_staff
FOR EACH ROW
EXECUTE FUNCTION public.nms_require_verified_docs_before_staff_approval();

CREATE OR REPLACE FUNCTION public.nms_try_assign_permanent_employee_id(p_staff_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_staff record;
  v_match text[];
  v_code text;
  v_year text;
  v_serial integer;
  v_new_id text;
  v_previous_setting text;
  v_required text[] := ARRAY[
    'identity_document',
    'passport_photo',
    'class_10_certificate',
    'class_12_certificate',
    'qualification_certificate',
    'nursing_marksheet',
    'nursing_registration'
  ];
BEGIN
  SELECT id, hospital_id, temp_employee_id, employee_id,
         permanent_employee_id, onboarding_status,
         experience_years, previously_employed, approved_at
    INTO v_staff
    FROM public.nursing_staff
   WHERE id = p_staff_id
   FOR UPDATE;

  IF NOT FOUND THEN RETURN false; END IF;

  IF v_staff.experience_years > 0 THEN
    v_required := pg_catalog.array_append(v_required, 'experience_certificate');
  END IF;
  IF COALESCE(v_staff.previously_employed, false) THEN
    v_required := pg_catalog.array_append(v_required, 'relieving_letter');
  END IF;

  IF v_staff.permanent_employee_id IS NOT NULL THEN
    UPDATE public.staff_id_reservations
       SET status = 'activated',
           activated_at = COALESCE(activated_at, v_staff.approved_at, pg_catalog.now()),
           updated_at = pg_catalog.now()
     WHERE linked_staff_id = v_staff.id
       AND status IN ('reserved', 'invited');
    RETURN true;
  END IF;

  IF v_staff.onboarding_status IS DISTINCT FROM 'approved' THEN RETURN false; END IF;

  v_match := pg_catalog.regexp_match(
    COALESCE(v_staff.temp_employee_id, ''),
    '^TEMP-NUR-([A-Z0-9]+)-([0-9]{2})-[0-9]{4}$'
  );
  IF v_match IS NULL THEN
    RAISE EXCEPTION 'A valid temporary Employee ID is required before permanent ID assignment';
  END IF;

  v_code := v_match[1];
  v_year := v_match[2];

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(v_required) AS req(required_type)
    WHERE (
      SELECT d.verification_status
      FROM public.staff_documents d
      WHERE d.staff_id = v_staff.id
        AND d.hospital_id = v_staff.hospital_id
        AND d.document_type = req.required_type
      ORDER BY d.uploaded_at DESC, d.id DESC
      LIMIT 1
    ) IS DISTINCT FROM 'verified'
  ) THEN
    RETURN false;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_staff.hospital_id::text || ':NUR:' || v_year, 0)
  );

  SELECT COALESCE(MAX((substring(s.permanent_employee_id FROM '([0-9]{4})$'))::integer), 0)
    INTO v_serial
    FROM public.nursing_staff s
   WHERE s.hospital_id = v_staff.hospital_id
     AND s.permanent_employee_id LIKE ('NUR-' || v_code || '-' || v_year || '-%');

  LOOP
    v_serial := v_serial + 1;
    IF v_serial > 9999 THEN
      RAISE EXCEPTION 'Permanent Employee ID sequence exhausted for this hospital and year';
    END IF;
    v_new_id := 'NUR-' || v_code || '-' || v_year || '-' || pg_catalog.lpad(v_serial::text, 4, '0');
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.nursing_staff s
      WHERE s.hospital_id = v_staff.hospital_id
        AND s.id <> v_staff.id
        AND (s.employee_id = v_new_id OR s.permanent_employee_id = v_new_id)
    );
  END LOOP;

  v_previous_setting := current_setting('nms.internal_employee_id_assignment', true);
  PERFORM set_config('nms.internal_employee_id_assignment', 'on', true);

  UPDATE public.nursing_staff
     SET employee_id = v_new_id,
         permanent_employee_id = v_new_id,
         updated_at = pg_catalog.now()
   WHERE id = v_staff.id
     AND hospital_id = v_staff.hospital_id
     AND permanent_employee_id IS NULL;

  PERFORM set_config(
    'nms.internal_employee_id_assignment',
    COALESCE(NULLIF(v_previous_setting, ''), 'off'),
    true
  );

  UPDATE public.staff_id_reservations
     SET status = 'activated',
         activated_at = COALESCE(activated_at, pg_catalog.now()),
         updated_at = pg_catalog.now()
   WHERE linked_staff_id = v_staff.id
     AND status IN ('reserved', 'invited');

  RETURN true;
END;
$function$;

UPDATE public.staff_id_reservations r
   SET status = 'activated',
       activated_at = COALESCE(r.activated_at, ns.approved_at, pg_catalog.now()),
       updated_at = pg_catalog.now()
  FROM public.nursing_staff ns
 WHERE r.linked_staff_id = ns.id
   AND ns.permanent_employee_id IS NOT NULL
   AND r.status IN ('reserved', 'invited');
