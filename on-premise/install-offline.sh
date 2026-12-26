#!/usr/bin/env sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
BUNDLE=${1:-$ROOT/nursync-on-premise-images.tar.gz}
[ -f "$BUNDLE" ] || { echo "Offline image bundle not found: $BUNDLE"; exit 1; }
[ -f "$BUNDLE.sha256" ] || { echo "Offline bundle checksum file missing: $BUNDLE.sha256"; exit 1; }
EXPECTED=$(cat "$BUNDLE.sha256")
ACTUAL=$(sha256sum "$BUNDLE" | cut -d ' ' -f1)
[ "$EXPECTED" = "$ACTUAL" ] || { echo "Offline image bundle checksum mismatch."; exit 1; }
[ -f on-premise/.env ] || { echo "Create on-premise/.env from .env.example with hospital-specific secure values."; exit 1; }
command -v docker >/dev/null 2>&1 || { echo "Docker Engine is required."; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "Docker Compose plugin is required."; exit 1; }
echo "Loading the offline image bundle..."
gzip -dc "$BUNDLE" | docker load
echo "Starting the standard installation without pulling external images..."
NURSYNC_SKIP_BUILD=true sh on-premise/install.sh
