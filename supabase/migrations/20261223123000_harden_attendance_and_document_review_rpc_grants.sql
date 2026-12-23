-- These SECURITY DEFINER RPCs perform their own role and tenant checks.
-- Keep them callable only by authenticated sessions; anonymous/public callers
-- must not receive an EXECUTE privilege.
REVOKE ALL ON FUNCTION public.nms_attendance_review(uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nms_attendance_review(uuid, text, text)
  TO authenticated;

REVOKE ALL ON FUNCTION public.nms_review_staff_document(uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nms_review_staff_document(uuid, text, text)
  TO authenticated;
