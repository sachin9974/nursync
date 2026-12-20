-- NurSync: admission numbering and active-admission integrity
-- REVIEW DRAFT ONLY. Do not execute until explicitly approved.
-- Read-only audit (2026-12-20): 2 active admissions; no duplicate active
-- patient admissions were found. Hospitals table has no hospital code column.
-- Therefore admission numbers use a random, date-prefixed identifier rather
-- than a sequential hospital code. The unique index is the final collision guard.

ALTER TABLE public.admissions
  ADD COLUMN IF NOT EXISTS admission_number text;

-- Existing admissions remain NULL until an administrator chooses to backfill
-- them. New admissions should receive ADM-YYYYMMDD-XXXXXXXX (8 uppercase
-- alphanumeric characters generated with crypto.getRandomValues in the client).
CREATE UNIQUE INDEX IF NOT EXISTS admissions_hospital_admission_number_uidx
  ON public.admissions (hospital_id, admission_number)
  WHERE admission_number IS NOT NULL;

-- Prevent concurrent requests from admitting the same patient twice while
-- an earlier admission remains active. Existing duplicate check returned none.
CREATE UNIQUE INDEX IF NOT EXISTS admissions_one_active_per_patient_uidx
  ON public.admissions (hospital_id, patient_id)
  WHERE discharge_date IS NULL AND status = 'admitted';

-- Important implementation notes:
-- 1. Frontend must generate admission_number before insert and show it after save.
-- 2. Handle SQLSTATE 23505 with a friendly "already has an active admission"
--    message; for number collision, regenerate and retry once.
-- 3. Admission number is unique only within a hospital; never use it as a
--    cross-hospital identifier.
-- 4. Do not backfill old records or change RLS in this draft.
-- 5. The partial unique index is the authoritative protection against
--    simultaneous duplicate admissions; client-side filtering is only UX.
