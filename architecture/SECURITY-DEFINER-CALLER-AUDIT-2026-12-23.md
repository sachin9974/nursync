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



### Supervisor request RPC contract — verified in tracked source

- The authoritative definition for `nms_create_supervisor_request(uuid, uuid, text, text, text, uuid, text)` is present in `supabase/migrations/20261222070000_fix_supervisor_request_email_validation.sql`.
- It uses `SECURITY DEFINER` with an empty `search_path`, checks that the supplied actor is an active Nursing Superintendent in the supplied hospital, validates the email/mobile/name/reason, checks the department belongs to that hospital, rejects an email already present in profiles, inserts a pending Nursing Supervisor request, and writes an audit-log row.
- Migration `20261223120000_restrict_supervisor_request_rpc_to_service_role.sql` revokes PUBLIC/anon/authenticated and grants execution only to `service_role`. The current Edge Function authenticates the bearer token, checks the active Nursing Superintendent profile, then calls the RPC with the verified actor/hospital values.
- This is a source-level consistency finding only. The duplicate-email check is a read-before-insert check; a database uniqueness constraint would still be needed to prove race-safe duplicate prevention. The source review did not establish that constraint. No staging or live catalog verification was performed.

### Additional queue and RPC contract checks — 2026-12-23

- The worker writes `next_attempt_at` when delivery fails, but its queue read selects rows using only `status IN ('pending','failed')`; it does not filter by `next_attempt_at <= now()`. The visible worker therefore does not enforce its own 15-minute retry delay. Any effective backoff would have to be enforced by a separate caller/database guard, which was not established in the tracked source reviewed here.
- The worker's `processing` claim has no visible lease timestamp, lease owner, expiry, heartbeat, or stale-processing reclamation. A process crash after claim can leave a row stuck indefinitely unless an external recovery mechanism exists; none was found in the tracked migration/function inventory reviewed for this pass.
- The worker compares `x-worker-secret` and `NURSYNC_SECRET_KEY` with ordinary string equality. Constant-time comparison is not implemented in this source. Because this is an internal server-to-server endpoint, retain network/secret controls and consider a constant-time verifier; do not treat this source review as proof of exploitability.
- The Resend request does not send a provider idempotency key. The worker records `provider_message_id` only after the provider responds and the database update succeeds. A provider-success/database-failure window can therefore result in duplicate delivery on retry.
- Repository migration inventory and source search did not locate tracked SQL definitions for `nms_complete_invitation_acceptance`, `nms_create_role_invitation`, `nms_create_superintendent_role_invitation`, or `nms_review_supervisor_request`. GitHub code search is default-branch scoped, so its empty results are not treated as branch proof; the branch migration inventory is the basis for this finding. These definitions may exist in dashboard-applied SQL or another untracked source. Obtain the authoritative definitions and ACLs before release.
- The current manual retry paths are intentionally narrow: Hospital Admin retries only an invitation in the caller's hospital and pass an exact outbox ID; Nursing Superintendent retries only their own eligible Deputy Superintendent/Ward Incharge invitation and pass an exact outbox ID. The NS retry chooses the latest outbox row first and then checks its status/attempt count; it will conservatively refuse if the latest row is not retryable, even if an older row is failed. This avoids silently retrying stale history but should be treated as a product behavior, not an automatic recovery path.

### Required follow-up before release

1. Export authoritative definitions and grants for all four invitation/request RPCs from the intended staging database; verify expiry, email identity, role/hospital binding, duplicate active-role prevention, one-time token consumption, transactional outbox creation, and concurrency behavior.
2. Define queue retry semantics: enforce `next_attempt_at`, cap attempts, reclaim expired processing leases, and make provider delivery idempotent where supported. Add crash-window and concurrent-worker tests.
3. Verify worker-secret rotation and constant-time comparison; document which trusted callers can invoke the worker.
4. Add integration tests against the authoritative RPC SQL and queue schema before changing any Edge Function behavior. No production migration or secret change is authorized by this audit.


## Additional nursing handover consistency review — 2026-12-23

- The application-level handover acknowledgement flow performs Staff Nurse role/profile checks, verifies active linked staff and ward/date assignment, rejects self-acknowledgement, validates patient-row membership, and then calls the atomic `nms_acknowledge_nursing_handover` RPC. The RPC independently derives the caller from `auth.uid()`, requires exactly one active linked Staff Nurse row, locks the parent handover, checks tenant/ward/date scope, rejects self-acknowledgement, validates patient membership, and commits acknowledgement/detail/parent status in one transaction.
- The acknowledgement migration creates a partial unique index for one ward-scope acknowledgement per handover. Patient-scope duplicate acknowledgements are prevented by the parent-handover row lock plus an existence check inside the transaction.
- The draft creation repository handles a concurrent insert conflict (`23505`) by rereading the existing draft. This implies a database uniqueness constraint is expected, but its defining baseline schema is not present in the tracked migration set reviewed here.
- Patient handover and common ward detail saves use a client-side read-then-insert/update sequence. The tracked migration set does not establish the unique constraints on (handover, admission) patient rows or one ward detail row per handover. Without those constraints, concurrent first saves could create duplicate detail rows. Verify the authoritative table constraints/indexes before release; do not assume client-side `maybeSingle()` makes the operation atomic.
- Handover submission currently reads patient and ward detail counts in parallel, then separately updates the parent handover status. The update is scoped by handover ID and hospital but does not include `status = draft` in its filter. A database-side conditional transition or atomic submit RPC would provide stronger protection against concurrent edits/submissions. The exact RLS and trigger contract for this transition must be checked before changing the client workflow.
- The application requires at least one patient detail and one common ward detail before submission. The acknowledgement RPC only marks a handover completed when there is at least one patient, every patient is acknowledged, and a ward acknowledgement exists. These rules are aligned for normal application-created handovers, but should be retained together in integration tests.
- No database changes were applied. The above are source-level findings; the base table DDL, unique constraints, and effective live RLS policies were not established in this pass.


## Attendance and document-review RPC grant audit — 2026-12-23

- The branch candidate migration `20261222073000_restrict_attendance_rpc_to_staff_nurse.sql` explicitly checks `auth.uid()`, then `nms_role() = 'staff_nurse'`, before reading nursing staff rows. It scopes staff lookup to `nms_hospital_id()`, requires exactly one row with `coalesce(employment_status,'active')='active'`, validates GPS/photo inputs, and scopes check-out to the resolved staff/hospital with `check_out_at IS NULL`. The RPCs are SECURITY DEFINER with an empty search_path.
- The candidate migration revokes EXECUTE from PUBLIC/anon/authenticated and then grants it back to authenticated. This is expected for an authenticated RPC whose internal role/tenant checks are authoritative. However, the visible body does not directly select/check `profiles.is_active`; whether `nms_role()` rejects inactive profiles must be verified from its authoritative SQL definition. Do not claim inactive-account protection solely from this migration.
- The candidate RPC checks exactly one active nursing_staff row using a count followed by a separate select. The staff rows are not locked during this identity resolution. Verify unique constraints on active `nursing_staff.user_id` and race behaviour in a transaction-level test before relying on this as a concurrency invariant.
- `nms_get_my_primary_ward()` is also granted to authenticated after first revoking all browser-role grants. Its SQL body gates on Staff Nurse role, same hospital, active employment, and exactly one candidate staff row. This RPC is a read helper and is intentionally not available to anon.
- The 2026-12-23 grant migration removes PUBLIC/anon execution from `nms_attendance_review(uuid,text,text)` and `nms_review_staff_document(uuid,text,text)`, granting authenticated execution. Their authoritative function bodies are not present in the tracked migration set reviewed here. The role matrix, hospital scoping, active-profile check, state-transition rules, and audit behaviour therefore remain unverified at SQL-body level.
- The permanent Employee ID assignment RPC is revoked from PUBLIC/anon/authenticated and granted only to service_role. Its implementation is in the earlier hardening migration, where it locks the staff row, validates required verified documents, uses a transaction advisory lock for serial allocation, and updates the staff/reservation rows. Verify the trigger/function caller path still has the required privilege after this ACL change; the tracked migration excerpt does not include the trigger that invokes it.
- Existing automated tests for the attendance candidate are source-text assertions, not PostgreSQL execution tests. They verify the role check ordering, tenant filter, single active staff count, input validation, and EXECUTE grants, but do not exercise JWT claims, inactive profiles, SQL race conditions, Storage, or actual RLS.
- Release follow-up: obtain authoritative definitions for `nms_role()`, `nms_attendance_review`, `nms_review_staff_document`, and the permanent-ID trigger path; verify active-profile semantics, trigger execution after service_role-only RPC grant, and unique indexes on linked active staff; then run signed-JWT positive/negative tests for all eight roles. No SQL was applied to production.



## Permanent Employee ID assignment call-site audit — 2026-12-23

A deeper call-site check was completed after the grant review above:

- The tracked migration inventory contains the implementation of `nms_try_assign_permanent_employee_id(uuid)` in `20261219204610_harden_employee_id_and_document_approval.sql`; the later migration `20261223130000_restrict_permanent_employee_id_assignment_rpc.sql` makes it service_role-only.
- The tracked `hr-review-staff-profile` Edge Function approves the profile by updating `nursing_staff.onboarding_status` to `approved`. Its visible code does not call `nms_try_assign_permanent_employee_id`.
- The tracked Edge Function inventory was checked for a direct call to this RPC; no call was found. The relevant HR profile-review, HR staff repository, staff-onboarding repository, and onboarding workflow client files were also checked; no direct RPC call was found there.
- In the migration sources reviewed for this call path, the verified-document trigger is present, but no trigger declaration was located that invokes `nms_try_assign_permanent_employee_id`. The existing grant test only verifies the SECURITY DEFINER definition and service_role-only ACL; it does not verify a reachable caller.
- Therefore the branch currently has a **caller-path gap**: permanent Employee ID allocation after HR approval is not demonstrated by any tracked caller. If the function is not invoked by an untracked dashboard-installed trigger or other external database object, an approved staff record can remain without a permanent Employee ID. This is a functional release blocker, not a proven production incident.
- Do not fix this by exposing the mutator to authenticated clients. The safe resolution is to establish the authoritative trigger/caller design, then add a transaction-level test proving approval, required-document checks, permanent ID allocation, reservation activation, and rollback behavior as one consistent workflow. If the authoritative base schema confirms there is no caller, add a narrowly scoped SECURITY DEFINER trigger wrapper (or another server-side transactional caller) and retain the service_role-only direct RPC grant.
- No SQL was applied and no speculative trigger migration was added because the authoritative baseline trigger/function ownership and live schema were not available in this source-only review.
