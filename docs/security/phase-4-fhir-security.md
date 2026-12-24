# Phase 4 — Offline-First Local Security Contract

This contract supersedes FHIR as the initial Phase 4 security priority. FHIR R4 remains an optional future adapter and inherits these tenant, role and privacy boundaries.

## Identity and tenant binding
- Local authentication and session validation must work with the internet disconnected.
- The local server resolves the hospital tenant from trusted installation configuration and the authenticated account; never trust a browser-supplied hospital ID.
- One user account belongs to exactly one hospital. No multi-hospital membership or switching.
- Reject requests that attempt cross-hospital access, even if a client tampers with IDs or routes.
- Account provisioning, disable, role changes and password recovery are local auditable administrative actions.

## Authorization
- Enforce role, hospital, unit, ward and patient scope on the server for every request.
- Preserve exactly the existing eight roles; UI label Nursing Supervisor maps to `assistant_nursing_superintendent`.
- Super Admin remains aggregate-only and receives no patient-level record, identifier, document or handover access.
- HR Manager receives no patient/encounter access.
- Staff Nurse is limited to assigned patient/ward scope.
- Ward Incharge is limited to assigned ward scope.
- No database connection is exposed to browser clients.

## Data protection
- Patient and staff data remain on hospital-controlled storage by default.
- Encrypt database backups and protected uploaded documents at rest; protect keys separately from backup media.
- Use TLS on the hospital LAN where supported by the deployment and issue a hospital-trusted certificate; do not silently fall back to insecure remote access.
- Do not store authentication secrets or authoritative patient data in browser local storage.
- Minimize local logs and telemetry; never log passwords, session tokens, patient identifiers or clinical narratives.
- Define retention and secure deletion with the hospital before go-live.
- Optional off-site backup is disabled by default and requires explicit hospital approval, data residency review and key custody agreement.

## Availability and recovery
- No external identity provider, CDN, public DNS lookup, cloud database or license API may be required for local nursing workflows.
- Local service and database failures must fail closed for writes and clearly report unavailable state.
- Session revocation and emergency account disable must work locally.
- Backup integrity and restore must be verified through restore drills.
- Hospital IT owns physical security, network segmentation, firewall, UPS, backup media and local server access.

## Audit
Record actor, hospital, action, target reference, outcome, timestamp, reason code, client/session reference and correlation ID. Keep audit history append-only for normal application roles. Access to audit records is itself audited. Redact PHI and secrets from diagnostic logs.

## Security verification matrix

| Test | Expected |
|---|---|
| Internet disconnected, local server healthy | Local login and authorized nursing workflows work |
| Hospital A account requests Hospital B data | Deny and audit |
| Request spoofs tenant/hospital ID | Ignore supplied value; use trusted local tenant |
| HR Manager requests patient context | Deny |
| Super Admin requests patient-level data | Deny |
| Staff Nurse requests unassigned patient | Deny |
| Ward Incharge requests patient outside assigned ward | Deny |
| Revoked local account/session makes a request | Deny |
| Duplicate idempotency key is submitted | No duplicate effect |
| Two users update same record version | Conflict surfaced; no silent overwrite |
| Internet unavailable during local operation | No critical-path external request |
| Optional cloud backup not approved | No patient data leaves hospital |
| Local backup is restored | Verified database, documents and audit continuity |
| FHIR adapter is unavailable | Local nursing workflows remain operational |

No production secrets, grants, policies, database schema or patient data are changed by this contract.
