#!/usr/bin/env bash
set -euo pipefail
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
ENV_FILE=on-premise/.env
TAG=${1:?Usage: bash on-premise/rollback.sh previous-image-tag}
[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE"; exit 1; }
case "$TAG" in *[!a-zA-Z0-9._-]*) echo "Invalid image tag."; exit 1;; esac
set -a
. "$ENV_FILE"
set +a
docker image inspect "nursync/on-premise:$TAG" >/dev/null 2>&1 || { echo "Previous image nursync/on-premise:$TAG is not present locally."; exit 1; }
mkdir -p on-premise/backups
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
BACKUP_ENV="on-premise/backups/env-before-rollback-$STAMP"
cp "$ENV_FILE" "$BACKUP_ENV"
chmod 600 "$BACKUP_ENV" "$ENV_FILE"
if grep -q '^NURSYNC_IMAGE_TAG=' "$ENV_FILE"; then
  sed -i "s/^NURSYNC_IMAGE_TAG=.*/NURSYNC_IMAGE_TAG=$TAG/" "$ENV_FILE"
else
  printf '\nNURSYNC_IMAGE_TAG=%s\n' "$TAG" >> "$ENV_FILE"
fi
echo "Switching application image to nursync/on-premise:$TAG (database is not rolled back)."
if ! docker compose --env-file "$ENV_FILE" -f on-premise/compose.yaml up -d --no-build nursync gateway; then
  cp "$BACKUP_ENV" "$ENV_FILE"
  docker compose --env-file "$ENV_FILE" -f on-premise/compose.yaml up -d --no-build nursync gateway
  echo "Rollback failed; restored previous runtime configuration."
  exit 1
fi
READY=false
for attempt in $(seq 1 30); do
  if docker compose --env-file "$ENV_FILE" -f on-premise/compose.yaml exec -T nursync node -e "fetch('http://127.0.0.1:8080/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then READY=true; break; fi
  sleep 2
done
if [ "$READY" != true ]; then
  cp "$BACKUP_ENV" "$ENV_FILE"
  docker compose --env-file "$ENV_FILE" -f on-premise/compose.yaml up -d --no-build nursync gateway
  echo "Previous image failed readiness; restored the prior runtime configuration."
  exit 1
fi
echo "Application rollback completed. Database schema and patient data were not reverted."
echo "Prior environment retained at $BACKUP_ENV"
