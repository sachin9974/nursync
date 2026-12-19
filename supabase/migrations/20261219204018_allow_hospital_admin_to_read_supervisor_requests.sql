GRANT SELECT ON TABLE public.nursing_role_requests TO authenticated;

DROP POLICY IF EXISTS "NMS hospital admin read supervisor requests" ON public.nursing_role_requests;
CREATE POLICY "NMS hospital admin read supervisor requests"
ON public.nursing_role_requests
FOR SELECT
TO authenticated
USING (
  hospital_id = (SELECT public.nms_hospital_id())
  AND (SELECT public.nms_role()) = 'hospital_admin'
);
