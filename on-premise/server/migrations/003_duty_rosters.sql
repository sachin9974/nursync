CREATE TABLE IF NOT EXISTS duty_rosters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  ward_id uuid NOT NULL,
  duty_date date NOT NULL,
  shift_code text NOT NULL CHECK (shift_code IN ('M','G','E','N','OFF')),
  assigned_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id,hospital_id) REFERENCES app_users(id,hospital_id) ON DELETE RESTRICT,
  FOREIGN KEY (ward_id,hospital_id) REFERENCES wards(id,hospital_id) ON DELETE RESTRICT,
  FOREIGN KEY (assigned_by,hospital_id) REFERENCES app_users(id,hospital_id) ON DELETE RESTRICT,
  UNIQUE (user_id,duty_date)
);
CREATE INDEX IF NOT EXISTS duty_rosters_hospital_date_idx
  ON duty_rosters(hospital_id,duty_date,ward_id);
