# Role Assignment and Invitation Workflow

This workflow preserves the approved distinction between platform onboarding and hospital operational permissions.

## 1. Super Admin → Hospital Admin
- Super Admin creates/sends the Hospital Admin invitation at the platform control-plane boundary.
- Hospital Admin accepts the invitation and establishes their own password.
- Super Admin may manage/revoke the platform-level Hospital Admin account invitation/access as a control-plane operation.
- This exception does not grant Super Admin access to hospital operational records. Super Admin remains aggregate-only for hospital metrics and cannot create/edit/delete/approve/reject hospital operational records.

## 2. Hospital Admin → Nursing Superintendent
- Hospital Admin manages the Nursing Superintendent invitation/request workspace.
- The invited Nursing Superintendent accepts and completes account activation.
- Hospital membership and role assignment are recorded with hospital scope and audit history.

## 3. Nursing Superintendent → Nursing Supervisor
- Nursing Superintendent submits a Nursing Supervisor request through the nursing leadership request workspace.
- Hospital Admin reviews and approves/rejects the Nursing Supervisor request.
- Rejection requires a reason. Both request and decision are audited.

## 4. Nursing Superintendent → Deputy Superintendent and Ward Incharge
- Nursing Superintendent directly manages Deputy Superintendent and Ward Incharge assignment/invitation within authorized hospital scope.
- Hospital Admin is not an approval intermediary for these two assignments.
- Effective dates, ward/scope assignment, actor and audit history are mandatory.

## 5. HR Manager → Nursing employees
- HR Manager separately reserves/provisions nursing employee identity and initiates onboarding.
- Employee completes nursing profile and required document submission.
- HR verifies documents and records verified, correction-required, or rejected outcome.
- Nursing employee onboarding is not routed through the Hospital Admin role-request workflow.

## Security invariants
- An invitation is not proof of accepted membership.
- Role activation requires verified identity, hospital membership and explicit authorization.
- Role changes never silently widen existing data scope.
- All invitation, approval, revocation and assignment transitions are auditable.
- UI menu visibility is not a permission check; server-side authorization and database RLS remain mandatory.
