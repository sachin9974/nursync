# NurSync On-Premise Package

This directory contains the hospital-owned local server foundation. It is not a production clinical release yet.

## Included
- PostgreSQL 16 on a private Docker network.
- Node.js API with offline password authentication and hashed sessions.
- Eight-role allowlist and one-hospital database boundary.
- Local one-time account invitations.
- HR workspace for employee ID reservation and assignment, Nursing Profile review, document verification, leave requests/review and summary reports. Staff Nurses and Ward Incharges can submit and view only their own leave requests; HR Manager, Nursing Superintendent and Deputy Superintendent review requests.
- Staff Nurse self-service Nursing Profile submission with mandatory identity, education, nursing qualification and registration documents; experience certificate and relieving letter are required when prior experience is declared.
- HR approval is blocked until the latest required documents are approved; correction requests reopen the Staff Nurse profile for updates.
- PDF/JPEG/PNG employee documents stored in the hospital PostgreSQL database (maximum 4 MB per document).
- Department, ward and bed setup APIs.
- Patient admission, ward/staff assignment and discharge APIs.
- Ward-scoped attendance and handover APIs.
- Append-only audit event storage and aggregate-only Super Admin summary.
- Caddy TLS gateway for managed ward clients.
- Versioned image selection and guarded application rollback script (database schema/data are not downgraded).
- Offline Docker image bundle preparation and air-gapped installation scripts.
- Interactive first Hospital Admin bootstrap and optional one-hospital Super Admin provisioning (aggregate-only, never inviteable).
- Paired age-encrypted database and Caddy TLS-state backup/restore scripts, plus a sample systemd daily backup timer.

## Client demo data
For a one-command local client demo, run `sh on-premise/demo-start.sh`. It builds and starts an isolated Docker Compose project bound to `127.0.0.1`, creates a private `.demo.env`, applies migrations, seeds the demo database and exports the local TLS root certificate. It prints the randomly generated role passwords on first setup. Stop it with `sh on-premise/demo-stop.sh`; this preserves the demo database and credentials.

For manual setup, after applying migrations to a fresh empty test database, run `NURSYNC_DEMO_MODE=1 npm run demo-seed --prefix on-premise/server`. The guarded seed creates one synthetic demo hospital, all eight roles, sample wards, beds, patients, roster, attendance, handover, leave and HR records. It generates random one-time passwords and prints them once; save them securely and change them after sign-in. The command refuses to run if any hospital or user data already exists. Never use demo seed data in a production database.

## Install
Follow the deployment contract in docs/deployment/phase-5-runtime-package.md. Never commit production credentials. The .env.example file contains placeholders only.

## Clinical release warning
A separate local LAN interface is included for dashboard, structure, patient census, staff invitations, roster, attendance, handover and audit. The GitHub Pages interface remains cloud-connected and is not the offline runtime. Keep this package on a synthetic-data test LAN until all release gates pass; do not use for patient care, live attendance or clinical handover.
