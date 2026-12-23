-- Permanent Employee ID assignment mutates a Staff Nurse identity record.
-- It is an internal SECURITY DEFINER operation and must not be exposed as an
-- authenticated/anonymous RPC. Trusted service-side workflows retain access.
REVOKE ALL ON FUNCTION public.nms_try_assign_permanent_employee_id(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nms_try_assign_permanent_employee_id(uuid)
  TO service_role;
