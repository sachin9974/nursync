-- Keep the parameterized ward-membership lookup internal.
-- It accepts an explicit hospital_id and is only called by SECURITY DEFINER
-- assignment RPC/trigger functions, which execute with their owner's rights.
-- Prevent direct authenticated/anonymous RPC calls from probing other hospitals.
REVOKE ALL ON FUNCTION public.nms_is_active_staff_in_ward(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nms_is_active_staff_in_ward(uuid, uuid, uuid) TO service_role;
