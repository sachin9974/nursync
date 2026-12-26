#!/usr/bin/env bash
set -euo pipefail
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
BACKUP=${1:?Usage: on-premise/restore.sh encrypted-database.dump.age [encrypted-caddy-data.age]}
CADDY_BACKUP=${2:-}
IDENTITY=${AGE_IDENTITY_FILE:?Set AGE_IDENTITY_FILE to the authorized private key file}
[ -f "$BACKUP" ] || { echo "Backup file not found."; exit 1; }
[ -f "$IDENTITY" ] || { echo "Age identity file not found."; exit 1; }
command -v age >/dev/null 2>&1 || { echo "Install age on the restore host."; exit 1; }
[ -f on-premise/.env ] || { echo "Missing on-premise/.env for the target hospital."; exit 1; }
docker compose --env-file on-premise/.env -f on-premise/compose.yaml up -d db
echo "Validating the encrypted database archive and recovery key before stopping services..."
age -d -i "$IDENTITY" "$BACKUP" | docker compose --env-file on-premise/.env -f on-premise/compose.yaml exec -T db pg_restore --list >/dev/null
if [ -n "$CADDY_BACKUP" ]; then
  [ -f "$CADDY_BACKUP" ] || { echo "Caddy data backup file not found."; exit 1; }
  age -d -i "$IDENTITY" "$CADDY_BACKUP" | tar -tzf - >/dev/null
fi
echo "WARNING: restore replaces database contents and, when supplied, Caddy TLS state. Verify the target hospital before continuing."
docker compose --env-file on-premise/.env -f on-premise/compose.yaml stop nursync gateway
age -d -i "$IDENTITY" "$BACKUP" | docker compose --env-file on-premise/.env -f on-premise/compose.yaml exec -T db sh -c 'pg_restore --clean --if-exists --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
if [ -n "$CADDY_BACKUP" ]; then
  age -d -i "$IDENTITY" "$CADDY_BACKUP" | docker compose --env-file on-premise/.env -f on-premise/compose.yaml run --rm -T --no-deps --entrypoint sh gateway -c 'tar -xzf - -C /data'
fi
docker compose --env-file on-premise/.env -f on-premise/compose.yaml up -d
READY=false
for attempt in $(seq 1 30); do
  if docker compose --env-file on-premise/.env -f on-premise/compose.yaml exec -T nursync node -e "fetch('http://127.0.0.1:8080/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then READY=true; break; fi
  sleep 2
done
[ "$READY" = true ] || { echo "Restored NurSync did not become ready; keep the system offline and investigate."; exit 1; }
echo "Restore command completed. Perform the documented post-restore acceptance checks."
[ -z "$CADDY_BACKUP" ] || echo "Caddy TLS CA data restored; verify ward clients trust the restored root certificate."
