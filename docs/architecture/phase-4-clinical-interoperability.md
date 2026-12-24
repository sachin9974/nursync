# Phase 4 — Offline-First Hospital Architecture

**Status:** GitHub-side architecture specification  
**Deployment model:** Hospital-owned on-premise local server  
**Network model:** Hospital LAN/Wi-Fi; internet is optional  
**Product boundary:** NurSync is a Nursing Management System (NMS), not an HMS.

## 1. Goal

NurSync must continue essential nursing operations when the hospital's internet connection is unavailable. All wards and nursing stations connected to the hospital LAN must read and update the same current hospital data through one local server.

The local hospital server is the authoritative runtime for that hospital. Internet connectivity must not be required for staff login, patient nursing census, ward/bed allocation views, duty roster, attendance, nursing handover, acknowledgements, or audit capture.

This design assumes the hospital LAN and local server remain operational during an internet outage. It does not claim that disconnected devices in separate networks can instantly share updates.

## 2. Non-goals and system boundaries

- NurSync is not an HMS and does not replace registration, billing, finance, insurance, laboratory, radiology, prescriptions, diagnosis or physician documentation.
- No mandatory cloud database, cloud authentication callback, external API, CDN, DNS lookup or internet license check may sit on the critical path for local nursing operations.
- No automatic cloud upload of patient information.
- No multi-hospital account switching. One account belongs to exactly one hospital.
- No independent writable patient database on every workstation. The local server is the single writer/authority for the hospital deployment.
- FHIR/HMS interoperability is an optional future adapter, not a prerequisite for offline operation.

## 3. Target topology

```mermaid
flowchart TB
  subgraph HOSPITAL["One hospital — private LAN / Wi-Fi"]
    W1["Ward workstation"]
    W2["Nursing station"]
    W3["Mobile / tablet"]
    SW["Hospital LAN switch / Wi-Fi"]
    APP["NurSync local application service"]
    DB[("Local hospital database")]
    FILES[("Protected local file storage")]
    AUTH["Local authentication + role/tenant guard"]
    AUDIT[("Append-only audit log")]
    BACKUP[("Encrypted local backup target")]
    W1 --> SW
    W2 --> SW
    W3 --> SW
    SW --> APP
    APP --> AUTH
    APP --> DB
    APP --> FILES
    APP --> AUDIT
    DB --> BACKUP
    FILES --> BACKUP
  end
  INTERNET["Internet — optional"] -. "updates / approved remote support / optional encrypted backup" .-> APP
```

All ward devices connect to the same local application endpoint using the hospital LAN. The application service validates identity and permissions and reads/writes the local database. A device must not connect directly to the database.

## 4. Offline behavior contract

| Condition | Expected behavior |
|---|---|
| Internet unavailable; LAN and local server healthy | Core nursing workflows continue normally across all connected wards |
| Internet restored | No bulk patient-data upload; optional approved maintenance/backup can resume |
| One workstation loses Wi-Fi/LAN | That workstation shows connection-lost state and must not claim a write succeeded; other connected wards continue |
| Local application service unavailable | All clients show service unavailable; recovery follows hospital IT runbook |
| Local database unavailable | Writes stop safely; no false success; restore/recovery is controlled |
| Power failure | UPS provides graceful shutdown window; recovery uses database crash-recovery and verified backups |
| Hospital LAN partition | Each isolated segment cannot claim global freshness; writes are blocked or explicitly marked unavailable until the authoritative server is reachable |

A client-side queued-write mode is not part of the initial release. It may be designed later only with conflict resolution, idempotency and explicit clinical safety review.

## 5. Local data and authority

- Each installation is provisioned for exactly one hospital tenant.
- Hospital data remains on hospital-controlled storage by default.
- Patient census is the nursing operational projection. Admission/registration master data remains owned by the hospital's HMS or approved hospital process.
- If no HMS integration is available, authorized hospital staff may maintain a nursing census under hospital policy; every create/change/transfer/discharge must be attributable and audited.
- No data is deleted merely because an external integration is unavailable.
- Local database backups and uploaded nursing documents are encrypted at rest, access-controlled and covered by retention policy.
- No patient identifiers or clinical payloads appear in telemetry, crash reports or ordinary application logs.

## 6. Authentication and authorization

- Local sign-in and session validation must work without internet access.
- The local server is authoritative for user-to-hospital binding and role grants.
- Preserve the existing eight roles: super_admin, hospital_admin, hr_manager, nursing_superintendent, deputy_superintendent, assistant_nursing_superintendent (UI label: Nursing Supervisor), ward_incharge, staff_nurse.
- Do not add a ninth role as part of Phase 4.
- One account is attached to one hospital only; no hospital switching.
- Enforce role, hospital, unit, ward and patient scope on the server for every request.
- Super Admin remains aggregate-only and must not receive patient-level access.
- HR Manager must not receive patient/encounter access.
- Password verification must not depend on a cloud identity provider at runtime. Password reset/recovery must have a documented hospital-admin-controlled offline procedure with audit and identity verification.
- Session expiry, revocation and emergency account disable must be enforceable locally.

## 7. Local reliability and consistency

- The local database is the sole write authority for the installation.
- All writes are transactional and use server-generated identifiers and timestamps.
- Mutations carry idempotency keys to prevent duplicate attendance, handover acknowledgements or assignment actions after retries.
- Use optimistic version checks for records that may be edited concurrently.
- Handover acknowledgements are immutable events; corrections are new audited events, not silent rewrites.
- The server uses a monitored local clock; time zone is configured for the hospital. Clock drift is surfaced to administrators.
- Local event processing must persist durable work before reporting success.
- No browser-local cache is authoritative for patient or staff data.

## 8. Backup, restore and disaster recovery

- Hospital IT owns backup destination, encryption-key custody, retention and restore testing.
- Support scheduled encrypted local backups to a separate physical target or hospital-controlled backup appliance.
- Optional off-site/cloud backup is disabled by default and requires hospital approval, documented data residency and encryption-key control.
- Backups include database, protected uploaded documents, configuration required for recovery and audit records.
- Define recovery point objective (RPO) and recovery time objective (RTO) with each hospital before go-live; do not promise universal values.
- Perform restore drills before production and at a hospital-approved interval.
- A backup is not considered valid until a restore verification succeeds.

## 9. Updates and support

- Routine nursing workflows must not require the vendor to operate the hospital server.
- Hospital IT owns server hardware, LAN, UPS, local DNS/IP, storage, backup and physical security.
- Deliver versioned, integrity-checked release packages with rollback instructions and database migration preflight/backup gates.
- Updates are initiated by authorized hospital IT during an approved maintenance window; never auto-update the live application during a shift.
- Remote vendor support is optional, time-limited, hospital-approved, auditable and disabled by default.
- The application must remain usable when vendor support services are unreachable.

## 10. Optional interoperability boundary

FHIR R4 (4.0.1) and other HMS adapters may be connected later through a server-side adapter. They are optional connectors and must not become dependencies for local login, local census, roster, attendance or handover. If an adapter is unavailable, local nursing operations continue and integration status is shown separately.

The existing FHIR contract utility/tests are retained as future-adapter groundwork; they do not mean a live HMS connection exists.

## 11. Phase 4 delivery slices

1. Offline-first architecture and hospital LAN topology.
2. Local authentication, one-hospital provisioning and server-enforced role/tenant guard.
3. Local database and durable event/transaction contracts.
4. Offline workflows for census, roster, attendance, handover and acknowledgements.
5. Backup, restore, audit, clock and disaster-recovery runbooks.
6. Signed update package, rollback and hospital IT handover contract.
7. Automated tests for internet independence, tenant isolation, duplicate requests, concurrent writes and recovery.

## 12. Release gates

Phase 4 is not production-ready until:
- A clean installation works without external internet access.
- Two or more ward clients on the same LAN see committed updates from each other.
- Local login, role checks and session revocation work with internet disconnected.
- Core workflows do not call cloud services or public CDNs at runtime.
- Server-side authorization rejects cross-hospital, cross-ward and unassigned-patient access.
- Concurrent updates and retry/duplicate requests do not create duplicate or lost clinical workflow events.
- Backup restore is tested and documented.
- Power interruption, local service restart, database recovery and LAN loss are tested.
- Hospital IT accepts ownership, support, backup and recovery responsibilities.
- No production patient data is used in automated tests.

## 13. Explicit release boundary

This document specifies architecture and acceptance requirements only. It does not deploy a local server, migrate the live Supabase project, copy production patient data, change production policies, or claim that the existing GitHub Pages site is an offline hospital deployment. A static GitHub Pages website alone cannot provide this on-premise local-server architecture.
