#!/usr/bin/env sh
set -eu
: "${NURSYNC_DB_APP_PASSWORD:?Set NURSYNC_DB_APP_PASSWORD}"
psql -v ON_ERROR_STOP=1 -v app_password="$NURSYNC_DB_APP_PASSWORD" -v db_name="$POSTGRES_DB" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nursync_app') THEN
    CREATE ROLE nursync_app LOGIN;
  END IF;
END
$$;
ALTER ROLE nursync_app PASSWORD :'app_password';
ALTER ROLE nursync_app SET timezone = 'Asia/Kolkata';
GRANT CONNECT ON DATABASE :"db_name" TO nursync_app;
SQL
