# Phase 5 — On-Premise Runtime and Installable Server

**Status:** Runtime/API foundation implemented; full NurSync clinical release remains in progress.  
**Parent:** Phase 4 offline-first hospital architecture  
**Target:** One hospital-owned local server, one hospital database, shared LAN clients.

## 1. Implemented in this branch
- Node.js 22 server and PostgreSQL 16 database package.
- Singleton hospital and eight approved role constraints.
- Local scrypt password authentication, hashed HMAC session digests, expiry and logout revocation.
- Local one-time invitations with role-specific issuer permissions and 24-hour expiry.
- Department, ward and bed creation/read APIs.
- Patient admission, ward/staff assignment, scoped patient list and discharge APIs.
- Attendance check-in/out and manager/ward-incharge scoped attendance view.
- Nursing handover creation, ward-scoped read and acknowledgement.
- Aggregate-only Super Admin summary; no patient-level Super Admin endpoint.
- Append-only audit event trigger and database least-privilege application role.
- Caddy TLS gateway, Docker Compose private network, first-admin bootstrap, encrypted backup and restore scripts.
- CI migration integration, server tests, Compose validation and container image build.

## 2. Non-negotiable boundaries
- One installation belongs to exactly one hospital; one account belongs to one hospital.
- NurSync remains a Nursing Management System, not an HMS.
- A single local PostgreSQL database is authoritative. Browsers never connect directly to PostgreSQL.
- Internet is not a runtime dependency for the local API.
- PostgreSQL is not published to ward clients; only the HTTPS gateway is exposed on the hospital LAN.
- No patient data is sent to vendor/cloud services by default.
- Existing Supabase production and GitHub Pages deployment remain untouched.

## 3. API/runtime boundary
The current API exposes a deliberately limited local workflow set. It is not yet a full replacement for the existing NurSync browser application. HR document lifecycle, full employee onboarding, password recovery, rosters, leave, reports, complete patient transfer workflow, acknowledgement listing, local frontend auth/data adapters and several role-specific screens still require implementation.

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
Latest successful CI evidence on the branch includes architecture verification, PostgreSQL migration, 472 root tests, 404 source/core tests, 15 on-premise tests, 16 handover tests, Compose validation and a Docker image build. These are software/CI checks only. Real hospital hardware, WAN-disconnect, multi-workstation LAN, certificate distribution, restore rehearsal and full frontend integration remain unverified.
