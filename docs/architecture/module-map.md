# Twelve Business Modules and Ownership

| # | Module | System of record / owner | Main contracts |
|---:|---|---|---|
| 01 | Identity & Membership | Platform identity and hospital membership | session.verified, membership.changed |
| 02 | Hospital Structure | Hospital Admin; hospital tenant | structure.changed, bed.availability.changed |
| 03 | Patient Management | Hospital Admin; patient/admission domain | patient.admitted, patient.transferred, patient.discharged |
| 04 | HR Management | HR Manager; nursing workforce | employee.reserved, employee.provisioned |
| 05 | Nursing Profile | HR Manager; nursing credentials/documents | profile.submitted, document.reviewed |
| 06 | Duty Roster | Ward Incharge; nursing assignment domain | roster.published, duty.assigned |
| 07 | Attendance | Individual staff; attendance domain | attendance.checked_in, attendance.checked_out, attendance.exception |
| 08 | Nursing Operations | Nursing leadership; ward-scoped nursing work | nursing.assignment.changed, ward.census.updated |
| 09 | Handover | Outgoing/incoming nursing staff | handover.submitted, handover.acknowledged |
| 10 | Approvals | Designated approver under policy | request.submitted, request.approved, request.rejected |
| 11 | Dashboard | Read models derived from authoritative modules | dashboard.snapshot.invalidated |
| 12 | Reports & Audit | Audit service and scoped reporting | audit.recorded, report.generated |

## Ownership rules
- One authoritative owner per business concept; dashboards and reports are read models, not alternate write stores.
- Patient directory and ward census derive from patient/admission and bed-allocation records.
- Roster does not own attendance punches; attendance is authoritative.
- Nursing profile owns verified nursing credentials; HR employee identity remains separate from patient identity.
- Events carry tenant scope, event ID, schema version, actor reference, occurred-at time, and correlation ID. Sensitive clinical content is not copied into broad event payloads.
- Consumers must be idempotent and retry-safe.
