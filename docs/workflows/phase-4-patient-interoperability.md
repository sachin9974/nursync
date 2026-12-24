# Phase 4 Workflow — Local Nursing Census and Patient Lifecycle

**Initial workflow:** Hospital-local nursing census; no internet or HMS connector required.

## Authority

NurSync is an NMS. It does not replace the HMS registration, billing or clinical record. Where an HMS is available, its admission/registration data remains authoritative and may be integrated later through an optional adapter. Where no integration is available, the hospital may authorize staff to maintain the nursing census locally under hospital policy.

## Local workflow

```mermaid
flowchart TD
  A["Authorized hospital staff opens local NurSync over LAN"]
  B["Local server authenticates account and resolves one hospital"]
  C["Server checks role, unit and ward permissions"]
  D{"Authorized for this action?"}
  E["Deny and audit"]
  F["Read current local nursing census"]
  G["Create or update nursing census entry under hospital policy"]
  H["Validate patient identifier, ward, bed and required fields"]
  I{"Valid and conflict-free?"}
  J["Reject with actionable validation error"]
  K["Commit transaction with version and idempotency key"]
  L["Append audit/event record"]
  M["Other LAN clients receive/read committed current state"]
  A --> B --> C --> D
  D -- No --> E
  D -- Yes --> F
  F --> G --> H --> I
  I -- No --> J
  I -- Yes --> K --> L --> M
```

## Patient lifecycle rules

- A local nursing census entry is not an HMS admission, billing event or medical diagnosis.
- Admission, transfer, bed/ward movement and discharge actions must be attributable to an authorized actor and follow hospital policy.
- Transfer updates the current nursing location; previous location and timestamp remain in audit history.
- Discharge closes the active nursing census entry; it does not delete the patient's nursing history or handover audit.
- Patient identifiers must be hospital-approved and unique within the hospital. Names or phone numbers alone are not safe matching keys.
- Duplicate or conflicting patient identity must be held for authorized review; never auto-merge records.
- A client must not show a write as successful until the local server confirms the transaction.
- If the server is unreachable, editing is disabled and the UI clearly indicates that data may be stale.

## LAN visibility

All wards connected to the same healthy hospital LAN and local NurSync server see committed changes after refresh/normal update propagation. A disconnected workstation cannot claim it has the latest data. No independent workstation database is allowed to silently diverge from the central local database.

## Role and permission rules

- Hospital Admin manages hospital-level configuration and approved user access; this does not grant unrestricted clinical access by default.
- Nursing Superintendent and delegated nursing leadership operate within their existing hospital/unit scope.
- Ward Incharge operates within assigned ward scope.
- Staff Nurse sees assigned patient/ward scope only.
- HR Manager receives no patient/encounter access.
- Super Admin remains aggregate-only and cannot query patient records or identifiers.

## Failure and recovery

| Failure | Result | Recovery |
|---|---|---|
| Internet outage only | No effect on local census workflow | Continue over LAN |
| One device loses LAN | That device becomes read-only/unavailable; other wards continue | Reconnect and reload authoritative state |
| Local server unavailable | All clients stop writes and show service unavailable | Hospital IT restores local service |
| Duplicate submit/retry | Same idempotency key returns prior result; no duplicate record | No manual cleanup |
| Concurrent edit | Version conflict is shown; user reloads and reconciles | Authorized re-edit with audit |
| Conflicting identity | No automatic merge | Authorized identity review |
| Optional HMS adapter unavailable | Local workflow continues; integration status shown separately | Adapter reconnect/reconciliation later |

## Acceptance criteria

- Internet disconnected: authorized users can sign in and use local census workflows.
- Two ward clients on one LAN see each other's committed changes.
- Client cannot bypass server authorization by changing request fields.
- Duplicate submits do not create duplicate census entries or lifecycle events.
- Concurrent edits are detected rather than silently overwriting newer data.
- Transfer and discharge preserve an auditable history.
- No test uses real patient information.
