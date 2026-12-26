#!/usr/bin/env sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
OUT=${1:-$ROOT/on-premise/caddy-root-ca.crt}
docker compose --env-file on-premise/.env -f on-premise/compose.yaml cp gateway:/data/caddy/pki/authorities/local/root.crt "$OUT"
chmod 644 "$OUT"
echo "Install this certificate only on hospital-managed trusted ward devices: $OUT"
