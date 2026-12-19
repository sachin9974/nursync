CREATE OR REPLACE FUNCTION public.nms_is_staff_in_my_assigned_ward(p_staff_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.nursing_staff ns
    JOIN public.nursing_incharge_ward_assignments ia
      ON ia.hospital_id = ns.hospital_id
     AND ia.nursing_incharge_id = (SELECT auth.uid())
     AND ia.is_active = true
     AND ia.ward_id = ns.ward_id
    WHERE ns.id = p_staff_id
      AND ns.hospital_id = (SELECT public.nms_hospital_id())
      AND ns.employment_status = 'active'
  )
  OR EXISTS (
    SELECT 1
    FROM public.nursing_staff_ward_assignments sa
    JOIN public.nursing_incharge_ward_assignments ia
      ON ia.hospital_id = sa.hospital_id
     AND ia.ward_id = sa.ward_id
     AND ia.nursing_incharge_id = (SELECT auth.uid())
     AND ia.is_active = true
    WHERE sa.nursing_staff_id = p_staff_id
      AND sa.hospital_id = (SELECT public.nms_hospital_id())
      AND sa.is_active = true
      AND (sa.effective_from IS NULL OR sa.effective_from <= CURRENT_DATE)
      AND (sa.effective_to IS NULL OR sa.effective_to >= CURRENT_DATE)
  );
$function$;

CREATE OR REPLACE FUNCTION public.nms_can_read_staff_ward_assignment(
  p_staff_id uuid,
  p_ward_id uuid,
  p_hospital_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT p_hospital_id = (SELECT public.nms_hospital_id())
    AND (
      EXISTS (
        SELECT 1
        FROM public.nursing_staff ns
        WHERE ns.id = p_staff_id
          AND ns.hospital_id = p_hospital_id
          AND ns.user_id = (SELECT auth.uid())
      )
      OR EXISTS (
        SELECT 1
        FROM public.nursing_incharge_ward_assignments ia
        WHERE ia.hospital_id = p_hospital_id
          AND ia.ward_id = p_ward_id
          AND ia.nursing_incharge_id = (SELECT auth.uid())
          AND ia.is_active = true
      )
    );
$function$;

REVOKE ALL ON FUNCTION public.nms_is_staff_in_my_assigned_ward(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.nms_can_read_staff_ward_assignment(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nms_is_staff_in_my_assigned_ward(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.nms_can_read_staff_ward_assignment(uuid,uuid,uuid) TO authenticated;

DROP POLICY IF EXISTS "NMS incharge read assignable and own ward staff" ON public.nursing_staff;
CREATE POLICY "NMS incharge read assignable and own ward staff"
ON public.nursing_staff
FOR SELECT TO authenticated
USING (
  hospital_id = (SELECT public.nms_hospital_id())
  AND (SELECT public.nms_role()) = 'ward_incharge'
  AND employment_status = 'active'
  AND (
    (ward_id IS NULL AND NOT public.nms_staff_has_active_ward_assignment(id))
    OR public.nms_is_staff_in_my_assigned_ward(id)
  )
);

DROP POLICY IF EXISTS "NMS read scoped nursing staff ward assignments" ON public.nursing_staff_ward_assignments;
CREATE POLICY "NMS read scoped nursing staff ward assignments"
ON public.nursing_staff_ward_assignments
FOR SELECT TO authenticated
USING (
  hospital_id = (SELECT public.nms_hospital_id())
  AND (
    (SELECT public.nms_is_manager())
    OR public.nms_can_read_staff_ward_assignment(nursing_staff_id, ward_id, hospital_id)
  )
);
