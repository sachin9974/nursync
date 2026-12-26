# Phase 5 — On-Premise Runtime and Installable Server

**Status:** Core local runtime, API and browser workspace implemented; hospital hardware/LAN acceptance and remaining legacy workflows are still pending.  
**Parent:** Phase 4 offline-first hospital architecture  
**Target:** One hospital-owned local server, one hospital database, shared LAN clients.

## 1. Implemented in this branch
- Node.js 22 server and PostgreSQL 16 local database package with nine versioned migrations, checksums, transactional application and advisory-lock serialization.
- Singleton hospital database boundary and the existing eight approved roles.
- Local scrypt password authentication, HMAC-protected session digests, expiry, logout, rate limiting, password change, admin-issued one-time password reset and session revocation.
- One-time role-scoped invitations and idempotent first Hospital Admin bootstrap with hidden password entry; optional one-hospital Super Admin provisioning is a separate bootstrap-only path.
- Department, ward, floor, room and bed creation/read APIs.
- Patient admission, role-scoped patient search, ward/bed/staff assignment, transfer and discharge APIs.
- Duty rosters with OFF-day guard, attendance check-in/out and automatic late status after M/G/E/N shift start; personal, assigned-ward and manager attendance views.
- Structured patient-wise/common-ward handover payloads, ward/floor/room context, individual acknowledgement listing and idempotent acknowledgements.
- Aggregate-only Super Admin summary with department-wise patient counts; no patient-level Super Admin endpoint.
- Append-only audit event trigger and least-privilege database application role.
- Local browser workspace for core nursing operations, role-specific navigation, patient search, split Staff Nurse/Ward Incharge attendance for nursing leadership and My Account password management.
- Caddy internal TLS gateway, separate private backend/edge networks, non-root/read-only API container and LAN-only HTTPS exposure.
- Hospital install scripts, air-gapped image bundle with SHA-256 transfer check, paired age-encrypted PostgreSQL/Caddy-state backup and restore, daily systemd timer and guarded application image rollback.
- CI PostgreSQL migration integration, 91 on-premise server/package tests, 404 source/core tests and 16 handover role/tenant tests; 171 JavaScript files parsed; synthetic demo seed and non-empty-database refusal verified; Compose validation, source/import audits and Docker image build PASS.

## 2. Non-negotiable boundaries
- One installation belongs to exactly one hospital; one account belongs to one hospital.
- NurSync remains a Nursing Management System, not an HMS.
- A single local PostgreSQL database is authoritative. Browsers never connect directly to PostgreSQL.
- Internet is not a runtime dependency for the local API.
- PostgreSQL is not published to ward clients; only the HTTPS gateway is exposed on the hospital LAN.
- No patient data is sent to vendor/cloud services by default.
- Existing Supabase production and GitHub Pages deployment remain untouched.

## 3. API/runtime boundary
The current API and local browser workspace cover the core nursing runtime: patient census and assignment, ward structure, rosters, attendance, structured handover and acknowledgement, invitations, local password recovery and audit. HR employee ID reservation/assignment, Nursing Profile submission/review, employee document upload/verification, leave requests/review and summary reports also have local APIs and browser workspaces. The legacy full browser application is not fully migrated; complete parity review, end-to-end workflow validation and remaining legacy role-specific screens remain outstanding.

The runtime readiness probe confirms database connectivity, schema migration presence, exactly one hospital and an active Hospital Admin. It does **not** certify clinical readiness or production acceptance.

## 4. Hospital release gates
A release cannot be called on-premise-ready until:
- all existing browser workflows use local APIs without Supabase/Auth/CDN/internet dependencies;
- local credentials and sessions work with WAN disconnected;
- all eight roles pass positive and negative authorization tests;
- cross-hospital access and cross-ward access are denied;
- audit events are durable and append-only;
- clinical writes are transactional and idempotent;
- backup restore is verified, not merely backup creation;
- all participating wards observe the same committed state over LAN;
- TLS root certificate is trusted on managed ward devices;
- installer, upgrade, rollback and recovery procedures pass on hospital-owned hardware.

## 5. Current verification
Latest complete successful CI revision (`95b7bec38faa9e8387882ece8521187d507b2540`) reports:
- Root test suite: 550 passed, 0 failed.
- Source/core test suite: 404 passed, 0 failed.
- On-premise server/package suite: 93 passed, 0 failed.
- Handover role/tenant suite: 16 passed, 0 failed.
- PostgreSQL migrations, architecture verification (8 roles, 12 architectures, 12 modules and 20 verification gates), 171 JavaScript parses, shell syntax, Compose validation, source/import audits, synthetic demo seed/roster-attendance consistency and Docker image build: PASS.

These are software/CI checks only. Real hospital hardware, WAN-disconnect, multi-workstation LAN, certificate distribution, backup/restore and rollback rehearsals, signed release verification and full legacy frontend integration remain unverified.
