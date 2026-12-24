#!/usr/bin/env sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
MODE=${1:-}
case "$MODE" in
  create)
    RELEASE_DIR=${2:?Usage: release-manifest.sh create release-directory minisign-secret-key}
    SECRET_KEY=${3:?Provide the release signing key file outside the repository}
    [ -d "$RELEASE_DIR" ] || { echo "Release directory not found."; exit 1; }
    [ -f "$SECRET_KEY" ] || { echo "Minisign secret key file not found."; exit 1; }
    command -v minisign >/dev/null 2>&1 || { echo "Install minisign on the trusted release workstation."; exit 1; }
    MANIFEST="$RELEASE_DIR/SHA256SUMS"
    (cd "$RELEASE_DIR" && find . -type f ! -name SHA256SUMS ! -name SHA256SUMS.minisig -print | LC_ALL=C sort | while IFS= read -r file; do sha256sum "$file"; done) > "$MANIFEST"
    minisign -S -s "$SECRET_KEY" -m "$MANIFEST"
    echo "Created signed release manifest: $MANIFEST.minisig"
    ;;
  verify)
    MANIFEST=${2:?Usage: release-manifest.sh verify SHA256SUMS minisign-public-key}
    PUBLIC_KEY=${3:?Provide the trusted publisher public key}
    [ -f "$MANIFEST" ] && [ -f "$MANIFEST.minisig" ] && [ -f "$PUBLIC_KEY" ] || { echo "Manifest, signature or public key is missing."; exit 1; }
    command -v minisign >/dev/null 2>&1 || { echo "Install minisign on the verification host."; exit 1; }
    minisign -Vm "$MANIFEST" -p "$PUBLIC_KEY"
    (cd "$(dirname "$MANIFEST")" && sha256sum -c "$(basename "$MANIFEST")")
    ;;
  *)
    echo "Usage: release-manifest.sh create release-directory minisign-secret-key | verify SHA256SUMS minisign-public-key"
    exit 2
    ;;
esac
