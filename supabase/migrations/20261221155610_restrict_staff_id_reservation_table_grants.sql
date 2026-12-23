-- Employee ID reservations are accessed through authorized Edge Functions
-- using the service role. The exposed client roles should not access this table.
REVOKE ALL ON TABLE public.staff_id_reservations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.staff_id_reservations TO service_role;
