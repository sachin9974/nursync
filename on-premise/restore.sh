#!/usr/bin/env bash
set -euo pipefail
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
BACKUP=${1:?Usage: on-premise/restore.sh encrypted-backup.dump.age}
IDENTITY=${AGE_IDENTITY_FILE:?Set AGE_IDENTITY_FILE to the authorized private key file}
[ -f "$BACKUP" ] || { echo "Backup file not found."; exit 1; }
[ -f "$IDENTITY" ] || { echo "Age identity file not found."; exit 1; }
command -v age >/dev/null 2>&1 || { echo "Install age on the restore host."; exit 1; }
echo "Validating the encrypted archive and recovery key before stopping services..."
age -d -i "$IDENTITY" "$BACKUP" | docker compose --env-file on-premise/.env -f on-premise/compose.yaml exec -T db pg_restore --list >/dev/null
echo "WARNING: restore replaces database contents. Stop application services and verify the target hospital before continuing."
docker compose --env-file on-premise/.env -f on-premise/compose.yaml stop nursync gateway
age -d -i "$IDENTITY" "$BACKUP" | docker compose --env-file on-premise/.env -f on-premise/compose.yaml exec -T db sh -c 'pg_restore --clean --if-exists --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
docker compose --env-file on-premise/.env -f on-premise/compose.yaml up -d
echo "Restore command completed. Perform the documented post-restore acceptance checks."
