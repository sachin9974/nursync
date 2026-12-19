GRANT SELECT ON TABLE public.staff_attendance TO authenticated;

DROP POLICY IF EXISTS "NMS HR read hospital attendance" ON public.staff_attendance;
CREATE POLICY "NMS HR read hospital attendance"
ON public.staff_attendance
FOR SELECT
TO authenticated
USING (
  hospital_id = (SELECT public.nms_hospital_id())
  AND (SELECT public.nms_role()) = 'hr_manager'
);
