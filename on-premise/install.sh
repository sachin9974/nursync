#!/usr/bin/env sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
[ -f on-premise/.env ] || { echo "Missing on-premise/.env. Copy .env.example and set secure values first."; exit 1; }
command -v docker >/dev/null 2>&1 || { echo "Docker Engine is required."; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "Docker Compose plugin is required."; exit 1; }
chmod 600 on-premise/.env
echo "Starting the private database..."
docker compose --env-file on-premise/.env -f on-premise/compose.yaml up -d db
echo "Building the application image..."
docker compose --env-file on-premise/.env -f on-premise/compose.yaml build nursync
echo "Applying versioned local database migrations..."
docker compose --env-file on-premise/.env -f on-premise/compose.yaml run --rm nursync npm run migrate
echo "Creating the first Hospital Admin. This step is interactive."
docker compose --env-file on-premise/.env -f on-premise/compose.yaml run --rm nursync npm run bootstrap-admin
echo "Starting the NurSync API and TLS gateway..."
docker compose --env-file on-premise/.env -f on-premise/compose.yaml up -d
echo "Install scaffold started. Verify HTTPS health and install Caddy's internal root CA on trusted ward devices before use."
