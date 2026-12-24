-- DRAFT ONLY — Phase 3 tenant/anonymous-grant hardening candidate.
-- Keep outside supabase/migrations until it passes on an isolated Supabase branch.
-- NEVER paste/run this against production without an approved change window and rollback plan.
-- Preflight checks are deliberately fail-closed.

BEGIN;

DO $preflight$
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles WHERE hospital_id IS NULL) THEN
    RAISE EXCEPTION 'Cannot enforce one-account-one-hospital: profiles with NULL hospital_id exist';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND contype = 'p'
      AND pg_get_constraintdef(oid) = 'PRIMARY KEY (id)'
  ) THEN
    RAISE EXCEPTION 'Unexpected profiles primary key; aborting';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace
      AND proname = 'nms_complete_invitation_acceptance'
  ) THEN
    RAISE EXCEPTION 'Invitation acceptance RPC missing; profile creation path not verified';
  END IF;
END
$preflight$;

-- Auth user id remains the sole profile key. A profile must always belong to
-- exactly one hospital; the current invitation acceptance RPC supplies this.
ALTER TABLE public.profiles
  ALTER COLUMN hospital_id SET NOT NULL;

-- No anonymous policies exist on these tables. All application accounts sign in;
-- keep authenticated grants/policies unchanged and remove only anon privileges.
REVOKE ALL PRIVILEGES ON TABLE
  public.nursing_beds,
  public.nursing_buildings,
  public.nursing_floors,
  public.nursing_rooms,
  public.nursing_staff_ward_assignments,
  public.staff_document_types,
  public.staff_documents,
  public.staff_employment_history
FROM anon;

COMMIT;

-- Post-apply verification (run in isolated branch only):
-- 1. Re-run supabase/tests/phase3_security_contracts.sql.
-- 2. Re-run the eight-role / two-hospital JWT matrix.
-- 3. Confirm all eight tables remain usable by their authenticated role policies.
-- 4. Confirm no anonymous request can read/write any hospital nursing data.
