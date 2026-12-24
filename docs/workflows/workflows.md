# Fresh Workflow Catalogue

Every workflow is designed as a state machine before UI or persistence. Each transition specifies actor, tenant, preconditions, side effects, emitted events, audit record, retry behavior, and terminal states.

| Workflow | Owner / actor | Outcome |
|---|---|---|
| Hospital registration | Designated platform operator | Draft tenant created; evidence reviewed; tenant activated only after approval |
| Hospital setup | Hospital Admin | Hospital structure configured |
| Employee onboarding | HR Manager | Nursing employee provisioned |
| Nursing profile verification | HR Manager | Documents reviewed and status recorded |
| Nursing leadership assignment | Hospital Admin / NS | Authorized nursing role assigned |
| Ward Incharge assignment | Nursing Superintendent | Effective-dated ward responsibility |
| Ward roster | Ward Incharge | Validated roster published |
| Staff duty assignment | Ward Incharge | Eligible shift assigned |
| Attendance | Individual staff member | Check-in/out and exceptions recorded |
| Patient admission | Hospital Admin | Patient admitted to eligible bed |
| Patient transfer | Authorized hospital role | Bed/ward transfer recorded |
| Patient discharge | Hospital Admin | Admission episode closed |
| Nursing handover | Outgoing/incoming nurses | Individual acknowledgements captured |
| Approval | Designated approver | Decision and reason audited |
| Nursing reporting | Authorized role | Scoped report generated |

## Patient admission
States: draft → validated → bed_reserved → admitted → transferred (repeatable) → discharged.
Recheck bed availability transactionally. No partial admission or double allocation. Update directory and ward census from authoritative admission/bed records. Correct errors through audited correction, not deletion of history. Prevent cross-tenant access.

## Roster and attendance
NS assigns Ward Incharge. Ward Incharge publishes ward roster and assigns eligible nursing staff. Each staff member records own attendance. NS sees Ward Incharge and Staff Nurse attendance in separate views. Roster is not attendance source of truth. Preserve original punches; corrections require actor and reason. Prevent duplicate active check-ins and overlapping shifts.

## Nursing handover
Only nursing staff handover; no HR/admin handover. Types: patient-wise and common ward. States: draft → submitted → partially_acknowledged → acknowledged; overdue may be escalated. Every receiving nurse acknowledges individually. Capture important medicines, pending care, safety concerns and, for common ward handover, equipment working/non-working status. No auto-acknowledgement. Preserve versions and audit history.

## Other workflows
HR onboarding: ID reservation → invitation/provisioning → profile submission → document verification → active/correction/rejected status.
Approvals: submitted → pending → approved/rejected; rejection requires reason and every transition is audited.
