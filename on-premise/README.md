# NurSync On-Premise Package

This directory contains the hospital-owned local server foundation. It is not a production clinical release yet.

## Included
- PostgreSQL 16 on a private Docker network.
- Node.js API with offline password authentication and hashed sessions.
- Eight-role allowlist and one-hospital database boundary.
- Local one-time account invitations.
- Department, ward and bed setup APIs.
- Patient admission, ward/staff assignment and discharge APIs.
- Ward-scoped attendance and handover APIs.
- Append-only audit event storage and aggregate-only Super Admin summary.
- Caddy TLS gateway for managed ward clients.
- Offline Docker image bundle preparation and air-gapped installation scripts.
- Interactive first Hospital Admin bootstrap.
- Age-encrypted backup and restore scripts, plus a sample systemd daily backup timer.

## Install
Follow the deployment contract in docs/deployment/phase-5-runtime-package.md. Never commit production credentials. The .env.example file contains placeholders only.

## Clinical release warning
The existing NurSync browser UI has not yet been migrated to these local APIs. Some workflows and security acceptance gates remain outstanding. Do not use this package for patient care, live attendance or clinical handover.
