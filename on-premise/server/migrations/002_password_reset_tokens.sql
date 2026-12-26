CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  created_by uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id,hospital_id) REFERENCES app_users(id,hospital_id) ON DELETE CASCADE,
  FOREIGN KEY (created_by,hospital_id) REFERENCES app_users(id,hospital_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS password_reset_one_pending_per_user
  ON password_reset_tokens(hospital_id,user_id)
  WHERE used_at IS NULL AND revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS password_reset_expiry_idx
  ON password_reset_tokens(expires_at);
