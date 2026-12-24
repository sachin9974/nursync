CREATE TABLE IF NOT EXISTS hospitals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_code text NOT NULL UNIQUE CHECK (hospital_code ~ '^[A-Z0-9_-]{2,24}$'),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 160),
  singleton_key boolean NOT NULL DEFAULT true UNIQUE CHECK (singleton_key = true),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  email text NOT NULL,
  full_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('super_admin','hospital_admin','hr_manager','nursing_superintendent','deputy_superintendent','assistant_nursing_superintendent','ward_incharge','staff_nurse')),
  password_hash text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (email),
  UNIQUE (id, hospital_id)
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  hospital_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id, hospital_id) REFERENCES app_users(id, hospital_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS auth_sessions_expiry_idx ON auth_sessions(expires_at);

CREATE TABLE IF NOT EXISTS local_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('hr_manager','nursing_superintendent','deputy_superintendent','assistant_nursing_superintendent','ward_incharge','staff_nurse')),
  token_hash text NOT NULL UNIQUE,
  created_by uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (created_by, hospital_id) REFERENCES app_users(id, hospital_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS local_invitation_pending_email ON local_invitations(hospital_id,email,role) WHERE accepted_at IS NULL AND revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS local_invitation_expiry_idx ON local_invitations(expires_at);

CREATE TABLE IF NOT EXISTS departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (id, hospital_id),
  UNIQUE (hospital_id, name)
);
CREATE TABLE IF NOT EXISTS wards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  department_id uuid NOT NULL,
  name text NOT NULL,
  floor text,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (id, hospital_id),
  UNIQUE (hospital_id, department_id, name),
  FOREIGN KEY (department_id, hospital_id) REFERENCES departments(id, hospital_id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS beds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  ward_id uuid NOT NULL,
  bed_code text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (id, hospital_id),
  UNIQUE (hospital_id, ward_id, bed_code),
  FOREIGN KEY (ward_id, hospital_id) REFERENCES wards(id, hospital_id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS patients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  local_patient_number text NOT NULL,
  display_name text NOT NULL,
  date_of_birth date,
  sex text CHECK (sex IN ('female','male','other','unknown')),
  admission_status text NOT NULL DEFAULT 'admitted' CHECK (admission_status IN ('admitted','transferred','discharged')),
  admitted_at timestamptz NOT NULL DEFAULT now(),
  discharged_at timestamptz,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, hospital_id),
  UNIQUE (hospital_id, local_patient_number),
  FOREIGN KEY (created_by, hospital_id) REFERENCES app_users(id, hospital_id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS patient_ward_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL,
  ward_id uuid NOT NULL,
  bed_id uuid,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  assigned_by uuid NOT NULL,
  assigned_staff_user_id uuid,
  FOREIGN KEY (assigned_staff_user_id, hospital_id) REFERENCES app_users(id, hospital_id) ON DELETE RESTRICT,
  FOREIGN KEY (patient_id, hospital_id) REFERENCES patients(id, hospital_id) ON DELETE RESTRICT,
  FOREIGN KEY (ward_id, hospital_id) REFERENCES wards(id, hospital_id) ON DELETE RESTRICT,
  FOREIGN KEY (bed_id, hospital_id) REFERENCES beds(id, hospital_id) ON DELETE RESTRICT,
  FOREIGN KEY (assigned_by, hospital_id) REFERENCES app_users(id, hospital_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS patient_one_current_assignment ON patient_ward_assignments(patient_id) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bed_one_current_patient ON patient_ward_assignments(bed_id) WHERE bed_id IS NOT NULL AND ended_at IS NULL;
CREATE TABLE IF NOT EXISTS staff_ward_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  ward_id uuid NOT NULL,
  assigned_by uuid NOT NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  FOREIGN KEY (user_id, hospital_id) REFERENCES app_users(id, hospital_id) ON DELETE RESTRICT,
  FOREIGN KEY (ward_id, hospital_id) REFERENCES wards(id, hospital_id) ON DELETE RESTRICT,
  FOREIGN KEY (assigned_by, hospital_id) REFERENCES app_users(id, hospital_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS staff_one_current_ward ON staff_ward_assignments(user_id) WHERE ended_at IS NULL;

CREATE TABLE IF NOT EXISTS attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  duty_date date NOT NULL DEFAULT CURRENT_DATE,
  ward_id uuid NOT NULL,
  check_in_at timestamptz,
  check_out_at timestamptz,
  status text NOT NULL DEFAULT 'present' CHECK (status IN ('present','absent','leave','half_day')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id, hospital_id) REFERENCES app_users(id, hospital_id) ON DELETE RESTRICT,
  FOREIGN KEY (ward_id, hospital_id) REFERENCES wards(id, hospital_id) ON DELETE RESTRICT,
  UNIQUE (user_id, duty_date)
);
CREATE TABLE IF NOT EXISTS handover_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  ward_id uuid NOT NULL,
  patient_id uuid,
  shift_code text NOT NULL CHECK (shift_code IN ('M','G','E','N','OFF')),
  handover_text text NOT NULL CHECK (length(trim(handover_text)) BETWEEN 1 AND 10000),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, hospital_id),
  FOREIGN KEY (ward_id, hospital_id) REFERENCES wards(id, hospital_id) ON DELETE RESTRICT,
  FOREIGN KEY (patient_id, hospital_id) REFERENCES patients(id, hospital_id) ON DELETE RESTRICT,
  FOREIGN KEY (created_by, hospital_id) REFERENCES app_users(id, hospital_id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS handover_acknowledgements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  handover_id uuid NOT NULL,
  acknowledged_by uuid NOT NULL,
  acknowledged_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (handover_id, hospital_id) REFERENCES handover_entries(id, hospital_id) ON DELETE CASCADE,
  FOREIGN KEY (acknowledged_by, hospital_id) REFERENCES app_users(id, hospital_id) ON DELETE RESTRICT,
  UNIQUE (handover_id, acknowledged_by)
);
CREATE TABLE IF NOT EXISTS audit_events (
  id bigserial PRIMARY KEY,
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  actor_user_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_hospital_time_idx ON audit_events(hospital_id, created_at DESC);
CREATE INDEX IF NOT EXISTS patients_hospital_status_idx ON patients(hospital_id, admission_status);
CREATE INDEX IF NOT EXISTS assignments_ward_active_idx ON patient_ward_assignments(hospital_id, ward_id) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS handovers_ward_time_idx ON handover_entries(hospital_id, ward_id, created_at DESC);

CREATE OR REPLACE FUNCTION nursync_reject_audit_mutation() RETURNS trigger
LANGUAGE plpgsql AS $nursync$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only';
END;
$nursync$;
DROP TRIGGER IF EXISTS audit_events_append_only ON audit_events;
CREATE TRIGGER audit_events_append_only
BEFORE UPDATE OR DELETE ON audit_events
FOR EACH ROW EXECUTE FUNCTION nursync_reject_audit_mutation();
