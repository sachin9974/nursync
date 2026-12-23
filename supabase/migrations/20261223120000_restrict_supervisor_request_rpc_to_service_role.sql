-- The RPC accepts actor and hospital IDs from its caller.
-- Only the authenticated Edge Function may invoke it through service_role,
-- after authorizeUser verifies the Nursing Superintendent identity.
REVOKE ALL ON FUNCTION public.nms_create_supervisor_request(
  uuid, uuid, text, text, text, uuid, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.nms_create_supervisor_request(
  uuid, uuid, text, text, text, uuid, text
) TO service_role;
