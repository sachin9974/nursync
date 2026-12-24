CREATE TABLE IF NOT EXISTS employee_id_counters (
  hospital_id uuid PRIMARY KEY REFERENCES hospitals(id) ON DELETE CASCADE,
  last_value integer NOT NULL DEFAULT 0 CHECK (last_value >= 0)
);

CREATE TABLE IF NOT EXISTS employee_id_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  employee_id text NOT NULL,
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','linked','cancelled')),
  reserved_by uuid NOT NULL,
  linked_user_id uuid,
  reserved_at timestamptz NOT NULL DEFAULT now(),
  linked_at timestamptz,
  FOREIGN KEY (reserved_by,hospital_id) REFERENCES app_users(id,hospital_id) ON DELETE RESTRICT,
  FOREIGN KEY (linked_user_id,hospital_id) REFERENCES app_users(id,hospital_id) ON DELETE RESTRICT,
  UNIQUE (hospital_id,employee_id),
  UNIQUE (linked_user_id)
);
CREATE INDEX IF NOT EXISTS employee_id_reservations_status_idx ON employee_id_reservations(hospital_id,status,reserved_at DESC);

CREATE TABLE IF NOT EXISTS employee_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  employee_id text NOT NULL,
  title text NOT NULL CHECK (title IN ('Staff Sister','Staff Brother')),
  gender text NOT NULL CHECK (gender IN ('female','male')),
  date_of_birth date,
  phone text,
  designation text NOT NULL DEFAULT 'Staff Nurse',
  date_of_joining date,
  qualification text,
  nursing_registration_number text,
  employment_status text NOT NULL DEFAULT 'active' CHECK (employment_status IN ('active','on_leave','inactive')),
  previous_experience boolean NOT NULL DEFAULT false,
  previous_employer text,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id,hospital_id) REFERENCES app_users(id,hospital_id) ON DELETE RESTRICT,
  FOREIGN KEY (created_by,hospital_id) REFERENCES app_users(id,hospital_id) ON DELETE RESTRICT,
  FOREIGN KEY (updated_by,hospital_id) REFERENCES app_users(id,hospital_id) ON DELETE RESTRICT,
  UNIQUE (id,hospital_id),
  UNIQUE (user_id),
  UNIQUE (hospital_id,employee_id)
);
CREATE INDEX IF NOT EXISTS employee_profiles_hospital_status_idx ON employee_profiles(hospital_id,employment_status);

CREATE TABLE IF NOT EXISTS employee_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  employee_profile_id uuid NOT NULL,
  document_type text NOT NULL CHECK (document_type IN ('identity_proof','passport_photo','class_10_marksheet','class_12_marksheet','nursing_qualification_certificate','nursing_marksheet','nursing_registration_certificate','experience_certificate','relieving_letter','other')),
  file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 180),
  mime_type text NOT NULL CHECK (mime_type IN ('application/pdf','image/jpeg','image/png')),
  byte_size integer NOT NULL CHECK (byte_size BETWEEN 1 AND 4194304),
  file_data bytea NOT NULL,
  verification_status text NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending','approved','rejected')),
  review_note text,
  uploaded_by uuid NOT NULL,
  reviewed_by uuid,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  FOREIGN KEY (employee_profile_id,hospital_id) REFERENCES employee_profiles(id,hospital_id) ON DELETE CASCADE,
  FOREIGN KEY (uploaded_by,hospital_id) REFERENCES app_users(id,hospital_id) ON DELETE RESTRICT,
  FOREIGN KEY (reviewed_by,hospital_id) REFERENCES app_users(id,hospital_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS employee_documents_review_idx ON employee_documents(hospital_id,verification_status,uploaded_at DESC);

CREATE TABLE IF NOT EXISTS leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  leave_type text NOT NULL CHECK (leave_type IN ('casual','sick','earned','other')),
  start_date date NOT NULL,
  end_date date NOT NULL,
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 3 AND 1000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  reviewed_by uuid,
  review_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  CHECK (end_date >= start_date),
  FOREIGN KEY (user_id,hospital_id) REFERENCES app_users(id,hospital_id) ON DELETE RESTRICT,
  FOREIGN KEY (reviewed_by,hospital_id) REFERENCES app_users(id,hospital_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS leave_requests_hospital_status_idx ON leave_requests(hospital_id,status,start_date);
