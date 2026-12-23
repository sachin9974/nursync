# NurSync SECURITY DEFINER Caller/Grant Audit — 2026-12-23

## Scope and limits

This is a source-level review of selected high-impact functions and their visible callers in the working branch `architecture/nursync-modular-foundation`. It is not a complete PostgreSQL catalog inventory, staging execution, signed-JWT test, or proof of production grants. No database changes were applied.

## Reviewed paths

### Permanent Employee ID assignment

- `nms_try_assign_permanent_employee_id(uuid)` is SECURITY DEFINER with an empty search_path.
- Candidate migration `20261223130000_restrict_permanent_employee_id_assignment_rpc.sql` revokes execution from PUBLIC, anon, and authenticated, then grants only service_role.
- The function performs the permanent ID mutation and reservation activation; it does not accept a caller-supplied hospital ID or actor ID.
- `nms_can_manage_employee_ids(uuid)` was initially defined with HR/Hospital Admin checks, but later migration `20261219205244_restrict_employee_id_changes_to_trusted_functions.sql` narrows the helper to the transaction-local internal assignment flag or service_role. This ordering is intentional defense-in-depth and must be tested as a whole.
- The approval guard trigger `nms_require_verified_docs_before_staff_approval` is SECURITY DEFINER and independently checks the latest required document status before onboarding can transition to approved. Trigger invocation is not equivalent to exposing the trigger function as an RPC.
- The HR review Edge Function validates the bearer token with Auth, loads the active caller profile, restricts caller role to HR Manager/Hospital Admin, scopes the target staff row to the caller's hospital, checks latest required documents, and then performs the service-role update. The database trigger remains a second approval guard.

### Attendance and document review

- `nms_attendance_review(uuid,text,text)` checks an authenticated caller, the operational-manager helper, an allowed decision, and the caller's hospital before updating a pending completed attendance row.
- `nms_review_staff_document(uuid,text,text)` checks an authenticated caller, HR Manager/Hospital Admin role, allowed review status, required remarks, and the caller's hospital before updating the document.
- Candidate migration `20261223123000_harden_attendance_and_document_review_rpc_grants.sql` removes PUBLIC/anon execution while retaining authenticated execution for these in-function-guarded RPCs.
- Candidate attendance check-in/out functions explicitly require the Staff Nurse role and exactly one active linked staff row in the caller's hospital. That migration remains branch-only.

### Nursing Superintendent history RPCs

- `nms_list_superintendent_invitations()` requires an active Nursing Superintendent profile and returns only invitations created by that profile in the same hospital, limited to Deputy Superintendent/Ward Incharge invitations.
- `nms_list_own_supervisor_requests()` requires an active Nursing Superintendent profile and returns only that profile's Nursing Supervisor requests in the same hospital.
- Both functions use an empty search_path, SECURITY DEFINER, revoke execution from PUBLIC/anon/authenticated before granting authenticated execution, and enforce their own caller identity and tenant scope.

## Findings and remaining verification

1. The selected source paths consistently use an empty search_path for the reviewed SECURITY DEFINER functions.
2. The reviewed history RPCs have explicit caller-role, active-profile, creator/actor, and hospital filters.
3. The Employee ID mutator's service_role-only grant is a candidate migration, not evidence of effective production grants. Validate trigger/caller behavior and catalog ACLs in isolated staging before promotion.
4. The attendance Staff Nurse guard is also candidate-only; the live database was previously observed to lack that guard.
5. The audit did not enumerate every SECURITY DEFINER function in the live catalog, all trigger dependencies, views, Storage policies, or every indirect caller. Do not treat this scoped source review as a complete security sign-off.
6. No staging database, signed-JWT PostgREST/Storage tests, two-hospital isolation test, merge, deployment, or production mutation was performed.

## Release decision

**No production merge/deploy approval.** Continue GitHub-side source review and test coverage. Promote candidate SQL only after isolated staging validation and the complete eight-role/two-hospital security matrix.


## Invitation acceptance and delivery review — 2026-12-23

### Invitation acceptance Edge Function

- `accept-user-invitation` validates the bearer token with Supabase Auth, hashes the supplied invitation token with SHA-256, and looks up a single `user_invitations` row by token hash and `status = invited`.
- It delegates the final state transition to `nms_complete_invitation_acceptance` with the invitation ID, authenticated Auth user ID, and token hash. This RPC must be the authoritative atomic check for expiry, invitee email identity, active/used state, role/hospital binding, and one-time consumption.
- The SQL definition and effective grants for `nms_complete_invitation_acceptance` are not present in the tracked migration set reviewed here. Therefore those critical invariants cannot be certified from this repository snapshot. Do not weaken or duplicate the transaction logic in the Edge Function as a substitute for reviewing the authoritative RPC.
- The Edge Function's preliminary lookup filters status but does not itself filter expiry or invitee email. This is safe only if the RPC rechecks both within its transaction; verify that before release.
- Acceptance currently returns HTTP 400 for any RPC error, including potential stale/expired/consumed invitation conflicts. Consider mapping known SQLSTATEs to 409/400 after the authoritative RPC contract is available.

### Invitation email worker

- Worker access is protected by a constant-time-unverified shared-secret string comparison in the request header; no user JWT is accepted.
- The worker scopes queue reads and claims by hospital and invitation, and when an `outbox_id` is supplied also scopes to that exact row. Manual retry paths pass the selected exact outbox ID.
- Initial invitation triggers omit `outbox_id`; the worker consequently processes up to ten eligible pending/failed rows for that invitation. Confirm that multiple outbox rows per invitation are intentional and that the initial trigger is expected to batch them.
- The claim uses a conditional status update to `processing`, preventing two concurrent workers from claiming the same still-pending/failed row. A durable lease/recovery mechanism for rows stranded in `processing` is not established by this function; operational recovery remains a separate release requirement.
- Resend delivery can succeed while the subsequent outbox status update fails. In that case, a later retry could send a duplicate email. Provider idempotency or a durable delivery receipt is needed to close this ambiguity; do not claim exactly-once email delivery.

### Provisioning model alignment

- `authorizeUser` permits platform Super Admin without a hospital assignment, but `super-admin-manage-hospital-admin` currently rejects a Super Admin profile without `hospital_id`. This is an unresolved model mismatch and needs an explicit platform-versus-hospital assignment decision.
- The tracked migration set does not contain authoritative definitions for `nms_create_role_invitation`, `nms_create_superintendent_role_invitation`, or `nms_review_supervisor_request`. Their concurrency locks, duplicate active-role constraints, token lifecycle and transactional outbox guarantees remain unverified.
- No speculative SQL or production change was made. Resolve the authoritative database contract first, then add tests against the real transaction semantics.

