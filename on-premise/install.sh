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
case "$POSTGRES_PASSWORD$NURSYNC_DB_APP_PASSWORD" in *[!a-zA-Z0-9_-]*) echo "Use URL-safe hexadecimal database passwords (for example, openssl rand -hex 32)."; exit 1;; esac
[ "$DATABASE_URL" = "postgresql://nursync_app:$NURSYNC_DB_APP_PASSWORD@db:5432/$POSTGRES_DB" ] || { echo "DATABASE_URL does not match the configured app database credentials."; exit 1; }
[ "$MIGRATION_DATABASE_URL" = "postgresql://$POSTGRES_USER:$POSTGRES_PASSWORD@db:5432/$POSTGRES_DB" ] || { echo "MIGRATION_DATABASE_URL does not match the configured admin database credentials."; exit 1; }
[ "${#NURSYNC_SESSION_SECRET}" -ge 32 ] || { echo "NURSYNC_SESSION_SECRET must contain at least 32 characters."; exit 1; }
case "$NURSYNC_LAN_BIND_IP" in 127.*|0.0.0.0) echo "NURSYNC_LAN_BIND_IP must be the server's static LAN address."; exit 1;; esac
case "$NURSYNC_BACKUP_AGE_RECIPIENT" in age1*) :;; *) echo "NURSYNC_BACKUP_AGE_RECIPIENT must be an age public recipient."; exit 1;; esac
echo "Starting the private database and creating the least-privilege application role..."
docker compose --env-file "$ENV_FILE" -f on-premise/compose.yaml up -d db
if [ "${NURSYNC_SKIP_BUILD:-false}" = "true" ]; then
  docker image inspect "nursync/on-premise:${NURSYNC_IMAGE_TAG:-0.3.0}" >/dev/null 2>&1 || { echo "Prebuilt offline NurSync image is missing."; exit 1; }
  echo "Using the prebuilt offline NurSync image."
else
  echo "Building the application image..."
  docker compose --env-file "$ENV_FILE" -f on-premise/compose.yaml build nursync
fi
echo "Applying versioned schema migrations with the separate database administrator credential..."
docker compose --env-file "$ENV_FILE" -f on-premise/compose.yaml run --rm -e DATABASE_URL="$MIGRATION_DATABASE_URL" nursync npm run migrate
echo "Creating the first Hospital Admin. This step is interactive."
docker compose --env-file "$ENV_FILE" -f on-premise/compose.yaml run --rm -e NURSYNC_ADMIN_EMAIL="${NURSYNC_ADMIN_EMAIL:-}" -e NURSYNC_ADMIN_NAME="${NURSYNC_ADMIN_NAME:-}" -e NURSYNC_SUPER_ADMIN_EMAIL="${NURSYNC_SUPER_ADMIN_EMAIL:-}" -e NURSYNC_SUPER_ADMIN_NAME="${NURSYNC_SUPER_ADMIN_NAME:-}" nursync npm run bootstrap-admin
echo "Starting the NurSync API and LAN TLS gateway..."
docker compose --env-file "$ENV_FILE" -f on-premise/compose.yaml up -d
READY=false
for attempt in $(seq 1 30); do
  if docker compose --env-file "$ENV_FILE" -f on-premise/compose.yaml exec -T nursync node -e "fetch('http://127.0.0.1:8080/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then READY=true; break; fi
  sleep 2
done
[ "$READY" = true ] || { echo "NurSync did not become ready. Check hospital server logs before retrying."; exit 1; }
echo "Export the Caddy root CA and install it on hospital-managed ward devices before access."
