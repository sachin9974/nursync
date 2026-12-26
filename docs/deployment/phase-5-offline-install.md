# Phase 5 — Air-Gapped / Offline Installation

The hospital LAN runtime does not require internet after installation. This procedure also supports a hospital server that cannot pull images directly.

## Prepare on an internet-connected build workstation
1. Check out the approved NurSync release source.
2. Copy `on-premise/.env.example` to `on-premise/.env` for Compose variable substitution. Placeholder values are sufficient for image preparation; no real hospital secrets are needed on the build workstation.
3. Run `sh on-premise/prepare-offline-bundle.sh`.
4. Transfer the generated `nursync-on-premise-images.tar.gz` and the exact matching source release to the hospital using the hospital's approved media process.
5. Do not transfer the build workstation `.env`, database passwords, session secret or age private identity.

## Install on the hospital server
1. Install Docker Engine, Docker Compose, `age`, and the hospital-approved OS security updates from approved offline media.
2. Place the matching source release on the server and create `on-premise/.env` from `.env.example` with the hospital's own LAN IP, local DNS name, strong unique passwords, session secret and backup age public recipient.
3. Copy the image bundle to the server.
4. Run `sh on-premise/install-offline.sh /path/to/nursync-on-premise-images.tar.gz`.
5. Export and distribute the Caddy local root certificate through hospital IT.
6. Verify `/health/live` and `/health/ready` from at least two ward workstations.

The bundle is tied to the exact image tags in the compose file. Build and test a new bundle for every approved release. Never mix source and image bundles from different commits.

## Internet outage after installation
Ward devices on the healthy hospital LAN continue to use the same local server and database. A WAN outage does not change the local API address or local authentication. If the LAN or server itself fails, connected wards cannot read or write shared records until the hospital IT recovery procedure restores service.
