# Phase 5 — On-Premise Runtime Package

**Status:** Implementation in progress; not yet approved for clinical use.

## Architecture
- One hospital-owned Linux server runs PostgreSQL, the NurSync API and a Caddy TLS gateway.
- All ward workstations use the same API/database over the hospital LAN.
- PostgreSQL is private to its own backend Docker network and has no published host port; the TLS gateway cannot directly reach the database network.
- Caddy exposes HTTPS only on the configured hospital LAN IP.
- Hospital IT must enable full-disk encryption on the server, restrict physical/console access, and keep the host OS and Docker Engine patched.
- Caddy uses an internal certificate authority. Hospital IT must distribute its root certificate to managed ward devices and provide local DNS.
- Core API has no cloud/Supabase runtime dependency.

## Install on a test server
1. Install Docker Engine, Docker Compose and `age`.
2. Copy `on-premise/.env.example` to `on-premise/.env`.
3. Set static LAN IP, local DNS name, hospital code/name (quote any `.env` values containing spaces), and generate three independent URL-safe secrets with `openssl rand -hex 32` (PostgreSQL admin password, application password, session secret). Put the two database passwords into their matching connection URLs exactly; the installer verifies they match and rejects unsafe URL characters.
4. Set `NURSYNC_BACKUP_AGE_RECIPIENT` to the hospital backup public key.
5. Restrict secrets: `chmod 600 on-premise/.env`. Use random passwords made of URL-safe hexadecimal characters when filling both PostgreSQL connection strings; the database admin and app passwords must differ.
6. Run `sh on-premise/install.sh`.
7. Create a local DNS A record mapping `NURSYNC_DOMAIN` to the server's static LAN IP. Permit ward-client HTTPS (TCP 443) to that IP only; do not expose PostgreSQL (5432), the Node API (8080), Docker socket or SSH to ward clients, and do not configure internet port forwarding.
8. Export the local TLS root certificate using `sh on-premise/export-ca.sh`. Distribute it through hospital IT to trusted ward workstations. Do not bypass certificate warnings.
9. Confirm `https://NURSYNC_DOMAIN/health/live` and `/health/ready` from a trusted ward workstation.

## First administrator
The installer interactively creates one Hospital Admin. Passwords are scrypt-hashed and are not echoed in a TTY. An optional local Super Admin can also be provisioned by setting both NURSYNC_SUPER_ADMIN_EMAIL and NURSYNC_SUPER_ADMIN_NAME before first bootstrap; it receives a separate password prompt and is attached to this one hospital only. Leave both values blank if no local Super Admin is required. Super Admin invitations are not permitted and its API is aggregate-only. Remove all bootstrap identity variables after setup and store credentials securely.

## Local API foundation
- Auth: `POST /api/v1/auth/login`, `GET /api/v1/auth/me`, `POST /api/v1/auth/logout`, `POST /api/v1/auth/change-password` (current-password verification, audit and revocation of other sessions), `POST /api/v1/users/{id}/password-reset` (Hospital Admin; HR Manager for Staff Nurse only), `POST /api/v1/auth/password-reset/complete` (one-time 30-minute token; revokes all sessions)
- Hospital: `GET /api/v1/hospital`
- Structure: `GET /api/v1/departments`, `GET /api/v1/wards`, `GET /api/v1/beds`, `GET /api/v1/staff` (Ward Incharge sees only assigned-ward Staff Nurses)
- Patients: `GET/POST /api/v1/patients`, `GET/POST /api/v1/patient-assignments`, `POST /api/v1/patients/{id}/discharge`
- Staff ward assignment: `GET/POST /api/v1/ward-assignments` (own ward for staff, assigned wards for Ward Incharge, hospital scope for managers)
- Roster: `GET/POST /api/v1/rosters` (single-date reads or bounded `from`/`to` range reads of at most 63 calendar days; includes linked check-in/out and late status; one roster per staff/date) (Nursing Superintendent/deputy/supervisor and assigned Ward Incharge; M/G/E/N/OFF); Night Shift (19:00–07:00) may check in after midnight against the previous roster date and remains late until check-in. Staff Nurse dashboard shows today's duty status and current week/month shift counts.
- Attendance: `POST /api/v1/attendance/check-in` (requires today's non-OFF roster and marks check-in after the assigned M/G/E/N start time as late), `POST /api/v1/attendance/check-out`, `GET /api/v1/attendance` (personal history for Staff Nurse, assigned-ward history for Ward Incharge, hospital-wide for nursing managers)
- Handover: `GET/POST /api/v1/handovers`, `GET /api/v1/handovers/{id}/acknowledgements`, `POST /api/v1/handovers/{id}/acknowledge`; structured payload stores patient condition, pending tasks, medication notes, important medicines, equipment status and common ward notes with floor/room/unit context
- HR employee lifecycle: `POST /api/v1/hr/employee-ids/reserve`, `GET /api/v1/hr/employee-ids`, `POST /api/v1/hr/employee-ids/assign`, `GET/POST /api/v1/hr/profiles`, `POST /api/v1/hr/profiles/submit`, `POST /api/v1/hr/profiles/{id}/review`, `GET/POST /api/v1/hr/documents`, `GET /api/v1/hr/documents/{id}/file`, `POST /api/v1/hr/documents/{id}/review`, `GET/POST /api/v1/leave-requests`, `POST /api/v1/leave-requests/{id}/review`, and `GET /api/v1/hr/reports/summary` (hospital-scoped HR Manager and nursing leadership permissions).
- Super Admin aggregate-only: `GET /api/v1/super-admin/summary`

Bearer tokens must only travel over HTTPS. Local rate limiting is process-scoped and must be supplemented by hospital network controls.

## Offline installation and upgrades
- On an internet-connected staging computer, run `sh on-premise/prepare-offline-bundle.sh` after creating a staging `.env`. Transfer the image archive, its `.sha256` checksum file and approved release source to the hospital; never transfer the staging `.env` or private keys.
- At the hospital, load the image archive with `sh on-premise/install-offline.sh`. It verifies the SHA-256 checksum and uses the prebuilt image without contacting npm or rebuilding. Keep the hospital `.env` local to that hospital.
- Create a publisher-signed release manifest on a trusted release workstation with `sh on-premise/release-manifest.sh create /path/to/release /secure/path/minisign.key`. Keep the signing key outside the repository and offline when not in use. Transfer `SHA256SUMS`, `SHA256SUMS.minisig`, the publisher public key through a separately trusted channel, and the release files.\n- On the hospital side, verify before loading images with `sh on-premise/release-manifest.sh verify /path/to/release/SHA256SUMS /secure/path/minisign.pub`. The script verifies both the minisign signature and every listed SHA-256 digest. Never distribute the private signing key.
- Before an application/schema upgrade, create and verify an encrypted backup. Deploy the approved versioned image and run its checksummed migration command. Keep the previous image available for application rollback; database rollback must use the hospital-approved restore procedure and a tested backup, not an improvised reverse migration.

## Application rollback
- Set `NURSYNC_IMAGE_TAG` to the approved image version in the hospital `.env` and keep the previous approved image locally before upgrading.
- If the new application image fails, run `bash on-premise/rollback.sh [previous-image-tag]`. The script verifies the previous image exists, saves the current environment, switches the application and gateway back, and waits for readiness.
- This rolls back the application image only. It does not downgrade PostgreSQL schema or revert patient data. Use the verified encrypted backup restore process only when a database restore is explicitly required.

## Encrypted backups
Set `NURSYNC_BACKUP_AGE_RECIPIENT` to the hospital's age public key and run `bash on-premise/backup.sh`. Backups are encrypted before writing to disk. Keep the private age identity offline and separate from the server.
Restore is destructive. Verify the hospital and both archives, then run `AGE_IDENTITY_FILE=/secure/path/age.key bash on-premise/restore.sh /path/to/database.dump.age /path/to/caddy-data.age`. This restores PostgreSQL and the Caddy TLS CA state. Perform post-restore checks before any clinical access.

## Release boundary
This server/API foundation does not yet replace the entire legacy browser application or every workflow. HR employee ID reservation/assignment, Nursing Profile submission and review, employee document upload/verification, leave requests/review and summary reports now have local APIs and browser workspaces; full parity review, end-to-end workflow validation and remaining legacy role-specific screens are still outstanding. Automated TLS certificate distribution remains outstanding. Signed release manifest generation and verification are implemented, but publisher key custody and a hospital-side signature verification rehearsal remain release gates. A guarded application-image rollback script is implemented but still requires a hospital rehearsal. Real hospital multi-ward LAN acceptance also remains outstanding. The local API includes ward-scoped assignment reads, patient assignment/transfer/search, attendance history and late status, structured handover acknowledgement listing, local password change/reset and a least-privilege database runtime role. Do not use for patient care or production attendance/handover.
