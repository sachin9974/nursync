-- Ward Incharge may read only attendance rows for Staff Nurses assigned to their active ward scope.
-- The existing SECURITY DEFINER helper validates the current user's assigned wards and hospital.
DROP POLICY IF EXISTS "NMS ward incharge read assigned ward attendance" ON public.staff_attendance;

CREATE POLICY "NMS ward incharge read assigned ward attendance"
ON public.staff_attendance
FOR SELECT
TO authenticated
USING (
  hospital_id = (SELECT public.nms_hospital_id())
  AND (SELECT public.nms_role()) = 'ward_incharge'
  AND public.nms_is_staff_in_my_assigned_ward(nursing_staff_id)
  AND (
    (SELECT auth.uid()) IS NULL
    OR (SELECT public.nms_role()) <> 'super_admin'
  )
);
