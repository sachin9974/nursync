CREATE OR REPLACE FUNCTION public.nms_create_supervisor_request(
    p_actor_id uuid,
    p_hospital_id uuid,
    p_full_name text,
    p_email text,
    p_mobile text,
    p_department_id uuid,
    p_request_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_request_id uuid;
    v_email text;
BEGIN
    -- Verify active Nursing Superintendent in the supplied hospital.
    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = p_actor_id
          AND hospital_id = p_hospital_id
          AND role = 'nursing_superintendent'
          AND is_active = true
    ) THEN
        RAISE EXCEPTION 'Not authorized';
    END IF;

    v_email := lower(btrim(p_email));

    IF p_full_name IS NULL
       OR length(btrim(p_full_name)) NOT BETWEEN 2 AND 120 THEN
        RAISE EXCEPTION 'Invalid full name';
    END IF;

    -- [.] matches a literal period without fragile backslash escaping.
    IF v_email IS NULL
       OR length(v_email) NOT BETWEEN 5 AND 254
       OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' THEN
        RAISE EXCEPTION 'Invalid email';
    END IF;

    IF p_mobile IS NULL
       OR p_mobile !~ '^[0-9]{10}$' THEN
        RAISE EXCEPTION 'Invalid mobile number';
    END IF;

    IF p_request_reason IS NULL
       OR length(btrim(p_request_reason)) NOT BETWEEN 5 AND 1000 THEN
        RAISE EXCEPTION 'Invalid request reason';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.departments
        WHERE id = p_department_id
          AND hospital_id = p_hospital_id
          AND is_active = true
    ) THEN
        RAISE EXCEPTION 'Department unavailable';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE lower(btrim(email)) = v_email
    ) THEN
        RAISE EXCEPTION 'Email already registered';
    END IF;

    INSERT INTO public.nursing_role_requests (
        hospital_id,
        requested_by,
        full_name,
        email,
        mobile,
        department_id,
        requested_role,
        request_reason,
        status
    )
    VALUES (
        p_hospital_id,
        p_actor_id,
        btrim(p_full_name),
        v_email,
        p_mobile,
        p_department_id,
        'nursing_supervisor',
        btrim(p_request_reason),
        'pending'
    )
    RETURNING id INTO v_request_id;

    INSERT INTO public.audit_logs (
        hospital_id,
        user_id,
        action,
        table_name,
        record_id
    )
    VALUES (
        p_hospital_id,
        p_actor_id,
        'nursing_supervisor_request_created',
        'nursing_role_requests',
        v_request_id
    );

    RETURN v_request_id;
END;
$function$;
