-- Employee ID fields are changed only by trusted Edge Functions (service_role)
-- or the internal permanent-ID assignment trigger, never by direct user updates.
CREATE OR REPLACE FUNCTION public.nms_can_manage_employee_ids(p_hospital_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT COALESCE(
    current_setting('nms.internal_employee_id_assignment', true) = 'on'
    OR auth.role() = 'service_role',
    false
  );
$function$;
