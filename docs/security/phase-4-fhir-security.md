# Phase 4 — FHIR Integration Security Contract

## Identity and tenant binding
- Authenticate each source system using a hospital-configured server-to-server OAuth2 credential or an explicitly approved equivalent.
- Bind each credential to exactly one hospital tenant and an allowlisted source-system identity.
- Never accept hospitalId/tenantId from a FHIR resource, browser request or event payload as authorization.
- One user account remains attached to one hospital; no hospital switching.
- Reject source/resource references that resolve outside the credential's tenant.

## Authorization
- Integration configuration and credential rotation are Hospital Admin-only.
- Clinical data visibility continues to use existing role and assignment scope; FHIR integration does not widen access.
- HR Manager has no patient/encounter access.
- Super Admin is aggregate-only: no FHIR search, resource read, payload view, export or patient identifier.
- Nursing roles do not receive integration credentials or unrestricted FHIR endpoint access.

## Data minimization
- Import only fields needed for nursing operations.
- Do not place PHI in event envelopes, logs, metric labels, traces, exception text or dead-letter metadata.
- Store raw FHIR payloads only in protected server-side storage with retention and access policy.
- Never place access tokens, client secrets or full patient identifiers in browser bundles or local storage.

## Transport and credential controls
- TLS required for all external traffic.
- OAuth2 tokens are short-lived and scoped to the approved FHIR API operations.
- Credentials are stored server-side, encrypted, rotated and revocable.
- Support connection disable and credential revocation without deleting clinical records or audit evidence.

## Audit
Record actor/source, tenant, action, resource type, internal/external reference, outcome, timestamp, correlation ID, mapping/profile version and reason code. Redact PHI and secrets. Audit access to protected payloads separately.

## Security verification matrix

| Test | Expected |
|---|---|
| Valid source credential bound to Hospital A | Accept only Hospital A resources |
| Hospital A credential sends Hospital B patient reference | Deny/quarantine; security audit |
| Request spoofs tenantId | Ignore supplied value; derive tenant from credential |
| Expired/revoked credential | Reject |
| HR Manager queries patient context | Deny |
| Super Admin queries patient/FHIR resource | Deny |
| Staff Nurse requests unassigned patient | Deny |
| Ward Incharge requests patient outside assigned ward | Deny |
| Hospital Admin reads integration secret | Secret never returned after write |
| Event/log contains PHI or token | Redaction test fails release |
| Replay attempts cross-tenant event | Deny |
| Duplicate FHIR event delivered | No duplicate effect |

No production secrets, grants, policies, database schema or patient data are changed by this contract.
