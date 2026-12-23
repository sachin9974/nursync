-- Let an active Nursing Superintendent view only their own supervisor requests.
-- Hospital Admin remains the only role with broad hospital-level request visibility.
CREATE OR REPLACE FUNCTION public.nms_list_own_supervisor_requests()
RETURNS TABLE (
    request_id uuid,
    full_name text,
    email text,
    requested_department text,
    request_reason text,
    request_status text,
    decision_reason text,
    created_at timestamptz,
    reviewed_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_actor public.profiles%ROWTYPE;
BEGIN
    SELECT *
      INTO v_actor
      FROM public.profiles
     WHERE id = auth.uid()
       AND role = 'nursing_superintendent'
       AND is_active = true
       AND hospital_id IS NOT NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active Nursing Superintendent required';
    END IF;

    RETURN QUERY
    SELECT
        r.id,
        r.full_name,
        r.email,
        d.name,
        r.request_reason,
        r.status,
        r.decision_reason,
        r.created_at,
        r.reviewed_at
    FROM public.nursing_role_requests AS r
    LEFT JOIN public.departments AS d
      ON d.id = r.department_id
     AND d.hospital_id = r.hospital_id
    WHERE r.hospital_id = v_actor.hospital_id
      AND r.requested_by = v_actor.id
      AND r.requested_role = 'nursing_supervisor'
    ORDER BY r.created_at DESC
    LIMIT 50;
END;
$function$;

REVOKE ALL ON FUNCTION public.nms_list_own_supervisor_requests() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nms_list_own_supervisor_requests() TO authenticated;
