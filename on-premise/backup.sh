#!/usr/bin/env bash
set -euo pipefail
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
[ -f on-premise/.env ] || { echo "Missing on-premise/.env"; exit 1; }
set -a
. on-premise/.env
set +a
: "${NURSYNC_BACKUP_AGE_RECIPIENT:?Set NURSYNC_BACKUP_AGE_RECIPIENT to the hospital backup public key}"
command -v age >/dev/null 2>&1 || { echo "Install age on the backup host."; exit 1; }
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
OUT=${1:-$ROOT/backups/nursync-$STAMP.dump.age}
mkdir -p "$(dirname "$OUT")"
umask 077
docker compose --env-file on-premise/.env -f on-premise/compose.yaml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' | age -r "$NURSYNC_BACKUP_AGE_RECIPIENT" -o "$OUT"
[ -s "$OUT" ] || { echo "Backup output is empty."; exit 1; }
echo "Encrypted backup created: $OUT"
