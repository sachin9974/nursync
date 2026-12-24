# NurSync Authenticated Regression Matrix

Status: test plan prepared; not executed  
Environment: requires a non-production staging project or approved test tenant with two hospitals and test accounts  
Rule: do not use production patient data for destructive or mutation tests.

## Global isolation and authentication checks

- [ ] Unauthenticated visitors are redirected to login for every protected page.
- [ ] An inactive profile cannot access protected pages or data.
- [ ] Hospital A users cannot read, create, update, or delete Hospital B records through direct REST/RPC calls.
- [ ] Changing a client-supplied hospital_id never changes the caller's effective hospital scope.
- [ ] Anonymous callers cannot execute protected RPCs or read private storage objects.
- [ ] Logout clears the session and redirects to login from every role workspace; specifically retest HR > Nursing Profile.

## Super Admin — aggregate-only, read-only

- [ ] Can view only assigned-hospital aggregate counts: patient total, nursing staff total, today's present, currently working, pending attendance approvals, completed shifts, department total, and current admitted patients by department.
- [ ] May read only the signed-in user's own profile row for session bootstrap; cannot retrieve other profile rows.
- [ ] Cannot retrieve patient/admission rows, nursing staff records, attendance rows, staff documents, employment history, audit logs, duty rosters, ward/patient assignments (including nursing_incharge_ward_assignments), hospital metadata, departments/wards/rooms/beds/buildings/floors/shifts, or nursing handover rows.
- [ ] Cannot read or upload private staff-document, staff-photo, or attendance-photo objects through Storage (storage.objects).
- [ ] Cannot create, update, delete, approve, reject, or assign operational records. Hospital Admin account creation/management remains limited to its separately approved account workflow.
- [ ] Dashboard counts are returned by a server-side aggregate-only operation scoped from auth.uid(); no client-supplied hospital ID.
- [ ] Hospital Admin account listing/create/update-email/reset-password/deactivate works only through the dedicated edge function, for the Super Admin's own assigned hospital; no other role can invoke it successfully.
- [ ] Direct REST/RPC attempts are denied even when UI controls are hidden.

## Hospital Admin

- [ ] Can view and manage only own-hospital functions permitted by policy.
- [ ] Can invite/manage Hospital Admin-related access only through the approved workflow.
- [ ] Can review Assistant Nursing Superintendent requests; cannot bypass Nursing Superintendent request origin.
- [ ] Patient registration and admission actions match the currently approved Hospital Admin policy.
- [ ] Cannot access another hospital's records.

## HR Manager

- [ ] Create Employee creates the intended temporary ID and does not silently create a full staff profile.
- [ ] Reserve Employee creates and lists reservations only through authorized server functions.
- [ ] Document Verification can approve/reject/request correction only for own-hospital documents.
- [ ] Nursing Profile can search/filter and open the correct staff record; On Leave is absent from the requested status filter.
- [ ] HR can access attendance history only at the approved read-only scope.
- [ ] HR Nursing Profile sign-out works repeatedly without duplicate handlers or stale session state.

## Nursing Superintendent

- [ ] Can submit Assistant Nursing Superintendent requests for Hospital Admin approval.
- [ ] Can directly invite Deputy Superintendent and Ward Incharge accounts and manage their ward assignments.
- [ ] Cannot approve Assistant Nursing Superintendent requests reserved for Hospital Admin.
- [ ] Can access approved nursing handover oversight without accessing another hospital.

## Deputy Superintendent

- [ ] Can access only the approved delegated nursing workflows.
- [ ] Cannot create Hospital Admin or HR accounts.
- [ ] Cannot act outside assigned hospital/ward scope.

## Assistant Nursing Superintendent

- [ ] Can access only the approved delegated nursing workflows.
- [ ] Cannot create Hospital Admin, HR Manager, Deputy Superintendent, or Ward Incharge accounts.
- [ ] Handover alert actions follow the permitted status transitions and actor attribution.

## Ward Incharge

- [ ] Can view only assigned ward patients and active staff in assigned wards.
- [ ] Can assign/reassign patients only within assigned wards and to active staff assigned to that ward.
- [ ] Can manage rosters only for assigned wards and eligible staff.
- [ ] Cannot view or change another ward's records.

## Staff Nurse

- [ ] Menu contains Dashboard, My Profile, Attendance, Duty Roster, My Assigned Patients, and Nursing Handover only.
- [ ] My Assigned Patients returns only currently assigned active patients in own hospital.
- [ ] Patient records are read-only; no register/edit/delete actions or direct API writes.
- [ ] Duty roster is view-only and scoped to the staff member.
- [ ] Handover supports patient-wise and ward-level handover with individual acknowledgements, per approved workflow.
- [ ] Attendance check-in/out is bound to the signed-in staff identity and own hospital.

## Release gate

- [ ] All eight roles pass the relevant tests using isolated test data.
- [ ] Cross-hospital negative tests pass for every role.
- [ ] Direct API/RPC negative tests pass; UI hiding alone is not accepted as authorization.
- [ ] Browser console/network checks show no missing assets, uncaught errors, or repeated failed storage bucket lookups.
- [ ] CI source validation passes.
- [ ] Product owner reviews results before merge/deployment.

## Branch-level automated architecture coverage (2026-12-23)

Latest successful GitHub Actions runs for current branch HEAD `3ade1fb06462ae279c962fd38ab79092be1af9e1`: [PR Run #703](https://github.com/sachin9974/nursync/actions/runs/51329823074) and [push Run #702](https://github.com/sachin9974/nursync/actions/runs/51329811650) both passed all workflow steps. Detailed test-count evidence from the preceding same-workflow run #657 recorded **315 automated tests, 0 failed**. Static validation checked 117 JavaScript files, 178 relative JavaScript imports, and 180 local HTML assets/links. The import graph confirmed 117/117 modules reachable, 0 unapproved orphans, and 0 import cycles; all page-weight budgets passed.

The automated suite includes:
- Eight approved role policy matrix and Super Admin aggregate-only policy exclusions.
- Super Admin route denial for individual attendance, patient, nursing-staff and roster pages.
- Tenant/hospital-scoped repository and application workflow tests for attendance, duty roster, patient/admission, patient assignment, nursing structure, staff ward assignment, HR document/profile review, Staff Nurse onboarding, employee reservations, nursing leadership requests/invitations and handover.
- FHIR R4 mapper shape checks, workflow transition/idempotency contract checks, approved knowledge context restrictions, cell router fail-closed behavior and runtime circuit-breaker checks.

These are unit/static tests, not authenticated browser or live Supabase integration tests. The role-by-role manual matrix below remains unexecuted until test accounts and an approved staging/test tenant are available. No production data should be used for destructive tests. The import graph's one standalone legacy auth facade is explicitly declared as a supported compatibility entrypoint; all other modules must be reachable from an HTML or declared entrypoint.
