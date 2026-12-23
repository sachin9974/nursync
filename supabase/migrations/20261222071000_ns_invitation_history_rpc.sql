-- Give each Nursing Superintendent a narrow, read-only view of invitations they created.
-- No direct SELECT grant or broad RLS policy is added to user_invitations or notification_outbox.
CREATE OR REPLACE FUNCTION public.nms_list_superintendent_invitations()
RETURNS TABLE (
    invitation_id uuid,
    full_name text,
    email text,
    invited_role text,
    invitation_status text,
    expires_at timestamptz,
    accepted_at timestamptz,
    created_at timestamptz,
    email_status text,
    email_attempts integer,
    email_sent_at timestamptz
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
        i.id,
        i.full_name,
        i.email,
        i.role,
        i.status,
        i.expires_at,
        i.accepted_at,
        i.created_at,
        COALESCE(o.status, 'not_queued'),
        COALESCE(o.attempts, 0),
        o.sent_at
    FROM public.user_invitations AS i
    LEFT JOIN LATERAL (
        SELECT no.status, no.attempts, no.sent_at
          FROM public.notification_outbox AS no
         WHERE no.invitation_id = i.id
           AND no.hospital_id = v_actor.hospital_id
         ORDER BY no.created_at DESC
         LIMIT 1
    ) AS o ON true
    WHERE i.hospital_id = v_actor.hospital_id
      AND i.invited_by = v_actor.id
      AND i.role IN ('deputy_superintendent', 'ward_incharge')
    ORDER BY i.created_at DESC
    LIMIT 50;
END;
$function$;

REVOKE ALL ON FUNCTION public.nms_list_superintendent_invitations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nms_list_superintendent_invitations() TO authenticated;
