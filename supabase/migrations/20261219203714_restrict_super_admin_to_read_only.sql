-- Keep Super Admin read access through nms_is_manager(), but exclude it from operational writes.
CREATE OR REPLACE FUNCTION public.nms_is_operational_manager()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $function$
  SELECT COALESCE(
    public.nms_role() IN (
      'hospital_admin',
      'nursing_superintendent',
      'deputy_superintendent',
      'nursing_supervisor'
    ),
    false
  );
$function$;

REVOKE ALL ON FUNCTION public.nms_is_operational_manager() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nms_is_operational_manager() TO authenticated;

DROP POLICY IF EXISTS "NMS manage roster" ON public.duty_rosters;
CREATE POLICY "NMS manage roster" ON public.duty_rosters
FOR ALL TO authenticated
USING (hospital_id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()))
WITH CHECK (hospital_id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()));

DROP POLICY IF EXISTS "NMS managers update own hospital location" ON public.hospitals;
CREATE POLICY "NMS managers update own hospital location" ON public.hospitals
FOR UPDATE TO authenticated
USING (id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()))
WITH CHECK (id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()));

DROP POLICY IF EXISTS "NMS manage nursing beds" ON public.nursing_beds;
CREATE POLICY "NMS manage nursing beds" ON public.nursing_beds
FOR ALL TO authenticated
USING (hospital_id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()))
WITH CHECK (hospital_id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()));

DROP POLICY IF EXISTS "NMS manage nursing buildings" ON public.nursing_buildings;
CREATE POLICY "NMS manage nursing buildings" ON public.nursing_buildings
FOR ALL TO authenticated
USING (hospital_id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()))
WITH CHECK (hospital_id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()));

DROP POLICY IF EXISTS "NMS manage nursing floors" ON public.nursing_floors;
CREATE POLICY "NMS manage nursing floors" ON public.nursing_floors
FOR ALL TO authenticated
USING (hospital_id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()))
WITH CHECK (hospital_id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()));

DROP POLICY IF EXISTS "NMS manage nursing rooms" ON public.nursing_rooms;
CREATE POLICY "NMS manage nursing rooms" ON public.nursing_rooms
FOR ALL TO authenticated
USING (hospital_id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()))
WITH CHECK (hospital_id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()));

DROP POLICY IF EXISTS "NMS manage staff" ON public.nursing_staff;
CREATE POLICY "NMS manage staff" ON public.nursing_staff
FOR ALL TO authenticated
USING (hospital_id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()))
WITH CHECK (hospital_id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()));

DROP POLICY IF EXISTS "NMS managers manage nursing staff ward assignments" ON public.nursing_staff_ward_assignments;
CREATE POLICY "NMS managers manage nursing staff ward assignments" ON public.nursing_staff_ward_assignments
FOR ALL TO authenticated
USING (hospital_id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()))
WITH CHECK (hospital_id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()));

DROP POLICY IF EXISTS "NMS manage shifts" ON public.shifts;
CREATE POLICY "NMS manage shifts" ON public.shifts
FOR ALL TO authenticated
USING (hospital_id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()))
WITH CHECK (hospital_id = (SELECT public.nms_hospital_id()) AND (SELECT public.nms_is_operational_manager()));

DROP POLICY IF EXISTS "NMS insert staff employment history" ON public.staff_employment_history;
CREATE POLICY "NMS insert staff employment history" ON public.staff_employment_history
FOR INSERT TO authenticated
WITH CHECK (
  hospital_id = (SELECT public.nms_hospital_id())
  AND (SELECT public.nms_is_operational_manager())
  AND changed_by = (SELECT auth.uid())
);

DROP POLICY IF EXISTS "NMS HR update hospital documents" ON public.staff_documents;
CREATE POLICY "NMS HR update hospital documents" ON public.staff_documents
FOR UPDATE TO authenticated
USING (
  hospital_id = (SELECT public.nms_hospital_id())
  AND (SELECT public.nms_role()) IN ('hr_manager', 'hospital_admin')
)
WITH CHECK (
  hospital_id = (SELECT public.nms_hospital_id())
  AND (SELECT public.nms_role()) IN ('hr_manager', 'hospital_admin')
);

CREATE OR REPLACE FUNCTION public.nms_attendance_review(
  p_attendance_id uuid,
  p_decision text,
  p_remarks text DEFAULT NULL::text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_hospital_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF NOT (SELECT public.nms_is_operational_manager()) THEN
    RAISE EXCEPTION 'Manager permission required';
  END IF;
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid approval decision';
  END IF;
  v_hospital_id := (SELECT public.nms_hospital_id());
  UPDATE public.staff_attendance
  SET approval_status = p_decision,
      approved_by = auth.uid(),
      approved_at = pg_catalog.now(),
      approval_remarks = NULLIF(pg_catalog.btrim(p_remarks), ''),
      updated_at = pg_catalog.now()
  WHERE id = p_attendance_id
    AND hospital_id = v_hospital_id
    AND approval_status = 'pending'
    AND check_out_at IS NOT NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pending completed attendance not found';
  END IF;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.nms_review_staff_document(
  p_document_id uuid,
  p_status text,
  p_remarks text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_hospital_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF public.nms_role() NOT IN ('hr_manager', 'hospital_admin') THEN
    RAISE EXCEPTION 'Not authorized to review documents';
  END IF;
  IF p_status NOT IN ('verified', 'rejected', 'correction_required') THEN
    RAISE EXCEPTION 'Invalid review status';
  END IF;
  IF p_status IN ('rejected', 'correction_required')
     AND NULLIF(pg_catalog.btrim(p_remarks), '') IS NULL THEN
    RAISE EXCEPTION 'Remarks are required for this action';
  END IF;
  v_hospital_id := public.nms_hospital_id();
  UPDATE public.staff_documents
  SET verification_status = p_status,
      reviewed_by = auth.uid(),
      reviewed_at = pg_catalog.now(),
      review_remarks = NULLIF(pg_catalog.btrim(p_remarks), '')
  WHERE id = p_document_id
    AND hospital_id = v_hospital_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document not found or access denied';
  END IF;
  RETURN pg_catalog.jsonb_build_object('success', true, 'status', p_status);
END;
$function$;
