# Phase 4 — Offline-First Acceptance Test Plan

**Test data:** Synthetic only.  
**Environment:** Hospital-like local server and isolated LAN.  
**Release state:** Acceptance requirements; tests must be implemented and executed before production readiness is claimed.

## A. Internet independence

| ID | Scenario | Expected |
|---|---|---|
| OFF-001 | Disconnect internet; keep LAN and local server healthy | Login and core workflows remain available |
| OFF-002 | Block public DNS and external CDN access | Application assets and API still load locally |
| OFF-003 | Block cloud auth/database endpoints | Local authentication and local database operations still work |
| OFF-004 | Restart browser after internet loss | User can reconnect to local service and reload authoritative state |

## B. Multi-ward shared state

| ID | Scenario | Expected |
|---|---|---|
| LAN-001 | Ward A creates synthetic census entry | Ward B sees committed entry within agreed local update interval |
| LAN-002 | Ward B transfers entry to another ward | Ward A sees updated location and history |
| LAN-003 | Two wards submit same idempotency key | Exactly one business effect |
| LAN-004 | One client loses Wi-Fi | Other connected wards continue; disconnected client cannot claim freshness |
| LAN-005 | LAN partition occurs | Isolated segment reports unavailable/stale; no false global consistency claim |

## C. Identity and authorization

| ID | Scenario | Expected |
|---|---|---|
| IAM-001 | Valid local user signs in without internet | Local session issued |
| IAM-002 | Disabled user reuses old session | Request denied |
| IAM-003 | Account attempts second hospital membership | Rejected |
| IAM-004 | Client tampers with hospital ID | Server ignores supplied tenant and denies cross-tenant access |
| IAM-005 | Staff Nurse requests unassigned patient | Denied |
| IAM-006 | Ward Incharge requests another ward | Denied |
| IAM-007 | HR Manager requests patient record | Denied |
| IAM-008 | Super Admin requests patient-level data | Denied; aggregate-only boundary retained |

## D. Transaction safety

| ID | Scenario | Expected |
|---|---|---|
| TX-001 | User retries after timeout with same idempotency key | Prior result returned; no duplicate effect |
| TX-002 | Two users edit same record version | One commit succeeds; stale edit gets conflict |
| TX-003 | Server fails before commit | No success response and no partial mutation |
| TX-004 | Server restarts after durable commit | Committed data and event survive |
| TX-005 | Handover acknowledgement is corrected | Original event retained; correction appended and audited |

## E. Backup and recovery

| ID | Scenario | Expected |
|---|---|---|
| DR-001 | Create encrypted backup | Backup integrity check succeeds |
| DR-002 | Restore to clean test environment | Database, documents and audit continuity verified |
| DR-003 | Simulate disk-capacity threshold | Alert raised before unsafe write failure |
| DR-004 | Simulate power interruption | Database recovery completes; committed transactions preserved |
| DR-005 | Restore older backup | Explicit approval and reconciliation required; no silent overwrite |

## F. Release gate

Do not call Phase 4 production-ready until all required tests are implemented, executed and passing in a representative local environment, the restore drill is signed off, and hospital IT/nursing leadership accept the operational runbook. Documentation-only acceptance criteria do not count as executed tests.
