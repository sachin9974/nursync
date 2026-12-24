# Phase 5 — On-Premise Runtime and Installable Server

**Status:** In progress — runtime foundation only  
**Parent:** Phase 4 offline-first hospital architecture  
**Target:** One hospital-owned local server, one hospital database, shared LAN clients  
**Release status:** Not production-ready; no clinical API is enabled in this foundation slice.

## 1. Objective

Turn the Phase 4 deployment architecture into a versioned, installable NurSync server package. The hospital must be able to host the application on its own infrastructure and let authorized ward workstations use one shared local system without requiring internet access for core nursing operations.

Phase 5 is implementation, not a claim that the existing GitHub Pages frontend has become an offline application. The current browser application still contains Supabase-specific authentication and data access. Those dependencies must be replaced or isolated behind a verified local-server adapter before clinical workflows can be enabled on-premise.

## 2. Non-negotiable boundaries

- One installation belongs to exactly one hospital; one account belongs to one hospital.
- Preserve the existing eight approved roles and their server-side authorization boundaries.
- NurSync remains an NMS, not an HMS.
- A single local server/database is authoritative. Browsers never connect directly to the database.
- Internet is not a runtime dependency for local authentication, nursing workflows, audit capture or recovery.
- No patient data is sent to vendor/cloud services by default.
- No local clinical write endpoint is enabled until authentication, tenant scoping, authorization, audit, transaction and idempotency gates pass.
- Existing Supabase production remains untouched during Phase 5 implementation and testing.
- No automatic deployment to GitHub Pages or hospital production.

## 3. Runtime target

Initial server foundation:
- Node.js 20+ service using built-in runtime APIs where possible.
- Versioned container image for repeatable hospital-IT installation.
- Health/liveness endpoint for process supervision.
- Readiness remains blocked until database, local identity, authorization, audit and migration checks are implemented and verified.
- Secrets are supplied by hospital-controlled environment/configuration and never committed to Git.
- Container runs as a non-root user and exposes no database port to ward clients.
- LAN/TLS ingress is a separately configured hospital-owned reverse proxy; the initial package binds to loopback by default.

Database target:
- Hospital-controlled PostgreSQL instance on the private server network.
- Database access is server-only; never publish its port to the ward LAN.
- Per-installation database and encryption secrets.
- Schema migrations are versioned, preflighted, backed up and reversible where technically safe.
- No schema migration is applied to the existing Supabase production project.

## 4. Delivery slices

1. **Runtime foundation:** server process, health contract, container packaging, CI tests and non-root execution.
2. **Local persistence:** PostgreSQL adapter, migration runner, transaction and backup contracts.
3. **Local identity:** offline login, password hashing, session lifecycle, first-admin provisioning and emergency recovery.
4. **Authorization:** eight-role policy enforcement, one-hospital isolation and ward/patient scope enforcement on every server request.
5. **Clinical services:** migrate workflows incrementally behind repository/use-case interfaces; no silent cloud fallback.
6. **Operational package:** hospital installer, TLS/LAN setup, backup/restore, update/rollback and diagnostics.
7. **Acceptance:** multi-ward LAN, internet-disconnected, role-negative, concurrency, restore and disaster-recovery tests with synthetic data.

## 5. Security and release gates

A release cannot be called on-premise-ready until:
- no runtime request for core nursing operations depends on Supabase/Auth/CDN/DNS/internet;
- local credentials and sessions work with internet disconnected;
- all eight roles pass positive and negative authorization tests;
- cross-hospital access is denied by server-side checks and database constraints;
- patient/ward scoping and HR/Super Admin exclusions are tested;
- audit events are durable and attributable;
- clinical writes are transactional and idempotent;
- backup restore is verified, not merely backup creation;
- all participating wards observe the same committed state over LAN;
- signed package/update and rollback procedures pass.

## 6. Current slice limitation

The Phase 5 foundation service only reports process liveness. It does not authenticate users, connect to a database, expose clinical data, or serve the existing browser application. Its readiness endpoint intentionally returns unavailable until the required clinical services are implemented. This is deliberate fail-closed behavior.
