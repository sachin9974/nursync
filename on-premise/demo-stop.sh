#!/usr/bin/env sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
ENV_FILE=on-premise/.demo.env
[ -f "$ENV_FILE" ] || { echo "No local demo configuration found."; exit 0; }
docker compose --project-name nursync-demo --env-file "$ENV_FILE" -f on-premise/compose.yaml down
echo "Local demo stopped. Synthetic demo database volume and one-time credentials were preserved."
