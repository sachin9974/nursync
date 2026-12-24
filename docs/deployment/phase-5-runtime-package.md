# Phase 5 — On-Premise Runtime Package

**Status:** Implementation in progress. Not yet approved for clinical use.

## Architecture

- One hospital-owned Linux server runs PostgreSQL, the NurSync API and a Caddy TLS gateway.
- All ward workstations use the same API/database over the hospital LAN.
- PostgreSQL is private to the Docker network and has no published host port.
- Caddy exposes HTTPS only on the hospital server's configured LAN IP.
- Caddy uses an internal certificate authority. Hospital IT must distribute and trust its root certificate on managed ward devices and provide local DNS for the configured domain.
- Core API runtime has no cloud/Supabase dependency. Do not enable internet-facing access.

## Install on a test server

1. Install Docker Engine, Docker Compose, and `age` on the hospital server.
2. Copy `on-premise/.env.example` to `on-premise/.env`.
3. Set a real static LAN IP, local DNS name, unique hospital code/name, strong unique PostgreSQL password and a random 32-byte-or-longer session secret. Keep the actual secrets outside Git.
4. Set the same PostgreSQL password in `POSTGRES_PASSWORD` and `DATABASE_URL`.
5. Restrict the file: `chmod 600 on-premise/.env`.
6. Run `sh on-premise/install.sh`.
7. Retrieve Caddy's internal root certificate from the gateway data volume and distribute it through hospital IT device management. Do not instruct staff to bypass browser certificate warnings.
8. Confirm `https://NURSYNC_DOMAIN/health/live` and `/health/ready` respond successfully from a trusted ward workstation.

## First administrator

The installer interactively creates one Hospital Admin. The password is hashed with scrypt; only a hash is stored. Do not share the initial password or leave bootstrap secrets in shell history.

## Local API foundation

- `POST /api/v1/auth/login`, `GET /api/v1/auth/me`, `POST /api/v1/auth/logout`
- `GET /api/v1/hospital`
- `GET /api/v1/departments`, `GET /api/v1/wards`
- `GET /api/v1/patients`, `POST /api/v1/patients` (admission restricted to Hospital Admin)
- `POST /api/v1/attendance/check-in`, `POST /api/v1/attendance/check-out`, `GET /api/v1/attendance`
- `GET /api/v1/handovers`, `POST /api/v1/handovers`, `POST /api/v1/handovers/{id}/acknowledge`

API tokens are bearer tokens. Use HTTPS; never send them over plain HTTP. Rate limiting is process-local and must be supplemented by hospital firewall/network controls.

## Encrypted backups

Use an age public key controlled by the hospital backup custodian. Set `NURSYNC_BACKUP_AGE_RECIPIENT`, then run `sh on-premise/backup.sh`. Keep encrypted backups on a separate, access-controlled storage target. Keep the private age identity offline and separate from the server.

Restore is destructive. Stop services, verify the target hospital and backup provenance, then run `AGE_IDENTITY_FILE=/secure/path/age.key sh on-premise/restore.sh /path/to/backup.dump.age`. Complete post-restore checks before allowing clinical access.

## Current hard limits

This is a local server/API foundation, not yet a complete migration of the existing browser UI or all workflows. User/staff provisioning beyond the first Hospital Admin, HR document lifecycle, duty rosters, leave, shift scheduling, role/ward assignment UI, full patient transfer/discharge, reporting, audit viewer, and compatibility adapters still need implementation and testing. Do not use it for patient care or production attendance/handover until the full release gates pass.
