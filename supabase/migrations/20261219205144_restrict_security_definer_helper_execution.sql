-- Helpers called by RLS and authenticated application code: signed-in only.
REVOKE ALL ON FUNCTION public.nms_can_read_staff_ward_assignment(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nms_can_read_staff_ward_assignment(uuid,uuid,uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.nms_is_staff_assigned_to_ward(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nms_is_staff_assigned_to_ward(uuid,uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.nms_is_staff_in_my_assigned_ward(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nms_is_staff_in_my_assigned_ward(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.nms_staff_has_active_ward_assignment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nms_staff_has_active_ward_assignment(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.nms_is_active_nursing_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nms_is_active_nursing_staff(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.nms_is_own_nursing_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nms_is_own_nursing_staff(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.nms_get_my_primary_ward() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nms_get_my_primary_ward() TO authenticated, service_role;

-- These are internal trigger/guard helpers, not API RPCs.
REVOKE ALL ON FUNCTION public.nms_can_manage_employee_ids(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.nms_protect_employee_ids() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.nms_require_verified_docs_before_staff_approval() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.nms_track_staff_employment_history() FROM PUBLIC, anon, authenticated;
