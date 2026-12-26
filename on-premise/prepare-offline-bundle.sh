#!/usr/bin/env sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
[ -f on-premise/.env ] || { echo "Create a local .env with non-production build values before preparing the bundle."; exit 1; }
set -a
. on-premise/.env
set +a
IMAGE_TAG=${NURSYNC_IMAGE_TAG:-0.4.0}
command -v docker >/dev/null 2>&1 || { echo "Docker Engine is required."; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "Docker Compose plugin is required."; exit 1; }
OUT=${1:-$ROOT/nursync-on-premise-images.tar.gz}
echo "Downloading the pinned service image tags and Node build base image..."
docker pull postgres:16-alpine
docker pull caddy:2-alpine
docker pull node:22-alpine
echo "Building the NurSync local API image..."
docker compose --env-file on-premise/.env -f on-premise/compose.yaml build nursync
echo "Saving all runtime and build images into an offline bundle..."
docker save postgres:16-alpine caddy:2-alpine node:22-alpine "nursync/on-premise:$IMAGE_TAG" | gzip -c > "$OUT"
sha256sum "$OUT" | cut -d ' ' -f1 > "$OUT.sha256"
echo "Offline image bundle ready: $OUT"
echo "Transfer the matching checksum file: $OUT.sha256"
echo "Transfer this bundle and the source release to the hospital. Never include .env or private keys."
