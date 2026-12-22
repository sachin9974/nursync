-- Harden the only application SECURITY DEFINER function found with a
-- non-empty search_path during the 2026-12-22 catalog audit.
-- All relation references in the function body are schema-qualified.
alter function public.nms_create_role_invitation(
  uuid, text, text, text, text, timestamptz, text, text
) set search_path = '';
