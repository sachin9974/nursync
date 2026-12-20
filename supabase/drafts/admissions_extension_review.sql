-- NurSync: proposed inpatient-admission schema extension
-- DRAFT ONLY. This file is NOT a Supabase migration and has NOT been executed.
-- Apply only after owner approval and after checking existing rows / workflows.
-- Read-only schema audit: public.nursing_beds and public.nursing_rooms exist,
-- but nursing_beds currently has 0 rows. One active admission exists and no
-- duplicate active patient admissions were found. Keep bed_number as legacy
-- text for now; do not add bed_id until bed-table uniqueness and RLS are designed.
-- Scope: nursing admission documentation only; excludes billing and full HMS workflows.

ALTER TABLE public.admissions
  ADD COLUMN IF NOT EXISTS admission_type text,
  ADD COLUMN IF NOT EXISTS provisional_diagnosis text,
  ADD COLUMN IF NOT EXISTS presenting_complaints text,
  ADD COLUMN IF NOT EXISTS referred_by text,
  ADD COLUMN IF NOT EXISTS treating_doctor text,
  ADD COLUMN IF NOT EXISTS attendant_name text,
  ADD COLUMN IF NOT EXISTS attendant_relationship text,
  ADD COLUMN IF NOT EXISTS attendant_mobile text,
  ADD COLUMN IF NOT EXISTS payment_category text,
  ADD COLUMN IF NOT EXISTS insurer_or_tpa text,
  ADD COLUMN IF NOT EXISTS consent_obtained boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS attendant_declaration boolean NOT NULL DEFAULT false;

-- Add guarded constraints so rerunning this draft does not duplicate them.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'admissions_admission_type_check'
      AND conrelid = 'public.admissions'::regclass
  ) THEN
    ALTER TABLE public.admissions
      ADD CONSTRAINT admissions_admission_type_check
      CHECK (admission_type IS NULL OR admission_type IN ('emergency', 'elective', 'transfer'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'admissions_payment_category_check'
      AND conrelid = 'public.admissions'::regclass
  ) THEN
    ALTER TABLE public.admissions
      ADD CONSTRAINT admissions_payment_category_check
      CHECK (payment_category IS NULL OR payment_category IN ('general', 'private', 'insurance', 'tpa', 'other'));
  END IF;
END $$;

-- Non-unique indexes only. Duplicate active admissions / bed conflicts need
-- a separate data audit and a transactional admission workflow before enforcing
-- uniqueness, because existing data and bed-allocation rules have not yet been verified.
CREATE INDEX IF NOT EXISTS admissions_hospital_admission_date_idx
  ON public.admissions (hospital_id, admission_date DESC);

CREATE INDEX IF NOT EXISTS admissions_hospital_active_patient_idx
  ON public.admissions (hospital_id, patient_id)
  WHERE discharge_date IS NULL AND status = 'admitted';

-- Not included intentionally:
-- * admission_number: requires an agreed hospital-wise numbering format and concurrency-safe allocator.
-- * patient phone/address/guardian demographics: belong in the patient-registration model, not duplicated per admission.
-- * billing amount, deposits, invoices, payment collection, package/charges: outside NurSync's nursing-only scope.
-- * bed uniqueness: requires confirming whether beds are represented by wards + free-text bed_number or a dedicated beds table.
-- * RLS changes: current admissions policies are retained; review after finalizing fields and role workflow.
