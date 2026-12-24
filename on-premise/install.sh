#!/usr/bin/env sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
ENV_FILE=on-premise/.env
[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE. Copy .env.example and set secure values first."; exit 1; }
command -v docker >/dev/null 2>&1 || { echo "Docker Engine is required."; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "Docker Compose plugin is required."; exit 1; }
chmod 600 "$ENV_FILE"
set -a
. "$ENV_FILE"
set +a
for key in NURSYNC_LAN_BIND_IP NURSYNC_DOMAIN NURSYNC_HOSPITAL_CODE NURSYNC_HOSPITAL_NAME NURSYNC_SESSION_SECRET POSTGRES_PASSWORD NURSYNC_DB_APP_PASSWORD DATABASE_URL MIGRATION_DATABASE_URL NURSYNC_BACKUP_AGE_RECIPIENT; do
  eval "value=\${$key:-}"
  [ -n "$value" ] || { echo "Missing required setting: $key"; exit 1; }
  case "$value" in *REPLACE_WITH*) echo "Replace the placeholder value for $key before installation."; exit 1;; esac
done
[ "$POSTGRES_PASSWORD" != "$NURSYNC_DB_APP_PASSWORD" ] || { echo "Database administrator and application passwords must be different."; exit 1; }
[ "${#NURSYNC_SESSION_SECRET}" -ge 32 ] || { echo "NURSYNC_SESSION_SECRET must contain at least 32 characters."; exit 1; }
case "$NURSYNC_LAN_BIND_IP" in 127.*|0.0.0.0) echo "NURSYNC_LAN_BIND_IP must be the server's static LAN address."; exit 1;; esac
case "$NURSYNC_BACKUP_AGE_RECIPIENT" in age1*) :;; *) echo "NURSYNC_BACKUP_AGE_RECIPIENT must be an age public recipient."; exit 1;; esac
echo "Starting the private database and creating the least-privilege application role..."
docker compose --env-file "$ENV_FILE" -f on-premise/compose.yaml up -d db
echo "Building the application image..."
docker compose --env-file "$ENV_FILE" -f on-premise/compose.yaml build nursync
echo "Applying versioned schema migrations with the separate database administrator credential..."
docker compose --env-file "$ENV_FILE" -f on-premise/compose.yaml run --rm -e DATABASE_URL="$MIGRATION_DATABASE_URL" nursync npm run migrate
echo "Creating the first Hospital Admin. This step is interactive."
docker compose --env-file "$ENV_FILE" -f on-premise/compose.yaml run --rm -e NURSYNC_ADMIN_EMAIL="${NURSYNC_ADMIN_EMAIL:-}" -e NURSYNC_ADMIN_NAME="${NURSYNC_ADMIN_NAME:-}" nursync npm run bootstrap-admin
echo "Starting the NurSync API and LAN TLS gateway..."
docker compose --env-file "$ENV_FILE" -f on-premise/compose.yaml up -d
echo "Export the Caddy root CA and install it on hospital-managed ward devices before access."
