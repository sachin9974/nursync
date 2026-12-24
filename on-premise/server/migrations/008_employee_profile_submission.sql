ALTER TABLE employee_profiles
  ADD COLUMN IF NOT EXISTS submission_status text NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_note text;

DO $nursync$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='employee_profiles_submission_status_check') THEN
    ALTER TABLE employee_profiles ADD CONSTRAINT employee_profiles_submission_status_check
      CHECK (submission_status IN ('draft','submitted','approved','correction_required'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='employee_profiles_reviewed_by_hospital_fk') THEN
    ALTER TABLE employee_profiles ADD CONSTRAINT employee_profiles_reviewed_by_hospital_fk
      FOREIGN KEY (reviewed_by,hospital_id) REFERENCES app_users(id,hospital_id) ON DELETE RESTRICT;
  END IF;
END
$nursync$;

CREATE INDEX IF NOT EXISTS employee_profiles_submission_idx
  ON employee_profiles(hospital_id,submission_status,updated_at DESC);
