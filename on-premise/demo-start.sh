#!/usr/bin/env sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
ENV_FILE=on-premise/.demo.env
command -v docker >/dev/null 2>&1 || { echo "Docker Engine is required for the local client demo."; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "Docker Compose plugin is required."; exit 1; }
command -v openssl >/dev/null 2>&1 || { echo "OpenSSL is required to generate local demo secrets."; exit 1; }
compose(){ docker compose --project-name nursync-demo --env-file "$ENV_FILE" -f on-premise/compose.yaml "$@"; }
if [ ! -f "$ENV_FILE" ]; then
  if docker volume inspect nursync-demo_nursync-db >/dev/null 2>&1; then
    echo "A demo database volume exists but its .demo.env file is missing. Refusing to replace its credentials."
    exit 1
  fi
  SESSION_SECRET=$(openssl rand -hex 32)
  POSTGRES_PASSWORD=$(openssl rand -hex 32)
  APP_PASSWORD=$(openssl rand -hex 32)
  cat > "$ENV_FILE" <<EOF
NURSYNC_LAN_BIND_IP=127.0.0.1
NURSYNC_DOMAIN=localhost
NURSYNC_IMAGE_TAG=0.4.0
NURSYNC_HOSPITAL_CODE=DEMO
NURSYNC_HOSPITAL_NAME="NurSync Demo Hospital"
NURSYNC_SESSION_HOURS=12
NURSYNC_SESSION_SECRET=$SESSION_SECRET
POSTGRES_DB=nursync_demo
POSTGRES_USER=nursync_admin
POSTGRES_PASSWORD=$POSTGRES_PASSWORD
NURSYNC_DB_APP_PASSWORD=$APP_PASSWORD
DATABASE_URL=postgresql://nursync_app:$APP_PASSWORD@db:5432/nursync_demo
MIGRATION_DATABASE_URL=postgresql://nursync_admin:$POSTGRES_PASSWORD@db:5432/nursync_demo
EOF
  chmod 600 "$ENV_FILE"
  echo "Created a private local demo configuration at $ENV_FILE."
fi
set -a
. "$ENV_FILE"
set +a
[ "$NURSYNC_LAN_BIND_IP" = "127.0.0.1" ] || { echo "The local demo must bind to 127.0.0.1 only."; exit 1; }
[ "$NURSYNC_DOMAIN" = "localhost" ] || { echo "The local demo domain must be localhost."; exit 1; }
[ "$NURSYNC_HOSPITAL_CODE" = "DEMO" ] || { echo "The local demo hospital code must remain DEMO."; exit 1; }

echo "Starting an isolated local demo database..."
compose up -d db
READY=false
for attempt in $(seq 1 30); do
  if compose exec -T db pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB" >/dev/null 2>&1; then READY=true; break; fi
  sleep 2
done
[ "$READY" = true ] || { echo "Demo database did not become ready."; exit 1; }

echo "Building the NurSync 0.4.0 local runtime..."
compose build nursync
echo "Applying local schema migrations..."
compose run --rm -e DATABASE_URL="$MIGRATION_DATABASE_URL" nursync npm run migrate

HOSPITAL_COUNT=$(compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT count(*) FROM hospitals;")
if [ "$HOSPITAL_COUNT" = "0" ]; then
  echo "Creating the synthetic demo hospital, sample records and one-time role passwords..."
  compose run --rm -e NURSYNC_DEMO_MODE=1 nursync npm run demo-seed
else
  DEMO_COUNT=$(compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT count(*) FROM hospitals WHERE hospital_code='DEMO';")
  USER_COUNT=$(compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT count(*) FROM app_users;")
  [ "$HOSPITAL_COUNT" = "1" ] && [ "$DEMO_COUNT" = "1" ] && [ "$USER_COUNT" = "12" ] || { echo "The isolated demo database is not a complete synthetic demo. Refusing to continue."; exit 1; }
  echo "Existing synthetic demo data found; keeping it unchanged. Original one-time passwords are not printed again."
fi

echo "Starting the local NurSync web app and API..."
compose up -d
READY=false
for attempt in $(seq 1 30); do
  if compose exec -T nursync node -e "fetch('http://127.0.0.1:8080/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then READY=true; break; fi
  sleep 2
done
[ "$READY" = true ] || { echo "NurSync did not become ready. Inspect: docker compose --project-name nursync-demo --env-file $ENV_FILE -f on-premise/compose.yaml logs"; exit 1; }
CA_READY=false
for attempt in $(seq 1 15); do
  if compose exec -T gateway test -f /data/caddy/pki/authorities/local/root.crt; then CA_READY=true; break; fi
  sleep 1
done
[ "$CA_READY" = true ] || { echo "Local TLS root certificate was not created by Caddy."; exit 1; }
compose cp gateway:/data/caddy/pki/authorities/local/root.crt on-premise/demo-root-ca.crt
chmod 644 on-premise/demo-root-ca.crt
echo ""
echo "NurSync client demo is ready at: https://localhost"
echo "Local certificate: on-premise/demo-root-ca.crt (trust it on this demo computer if the browser warns)."
echo "The database and containers are isolated under the nursync-demo project."
echo "Synthetic data only. Never use this local demo for patient care."
