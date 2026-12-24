# Phase 5 — Runtime Acceptance Matrix

**Code and CI tests alone do not constitute hospital production sign-off.** Hospital IT must record evidence from the target server and at least two ward workstations.

| Gate | Automated evidence | Hospital evidence required |
|---|---|---|
| Image build | Docker build in CI | Install on hospital server |
| Air-gapped install | Offline bundle scripts and image tags | Install from transferred image bundle with WAN disconnected |
| Schema | PostgreSQL migration integration | Fresh install and upgrade test |
| One hospital | Singleton DB constraint test | Verify hospital isolation |
| Super Admin privacy | Aggregate-only endpoint and department counts | Confirm no patient names, IDs or record-level endpoints are visible |
| Local login | scrypt/session unit tests | Login with internet disconnected |
| Role policy | API role guards and DB role constraints | Positive and negative tests for all eight roles |
| Attendance timing | Shift-start comparison and late-status migration | Validate M/G/E/N boundary times against the hospital clock |
| Ward scope | Assignment query contracts | Two wards verify cross-ward denial |
| Duty roster | Role-scoped roster API and OFF-day check-in guard | NS and Ward Incharge create rosters; OFF cannot check in |
| Attendance | Staff Nurse personal history and Ward Incharge ward scope | NS sees Staff Nurse and Ward Incharge attendance separately |
| Handover acknowledgements | Scoped acknowledgement list and idempotent acknowledgement | Outgoing/incoming ward staff verify individual acknowledgements |
| Structured handover | JSONB payload and ward/floor/room API tests | Verify patient-wise and common-ward fields, equipment and medicine notes |
| LAN shared state | API contract tests | Two clients observe same committed updates |
| Internet independence | No cloud runtime imports in server package | Disconnect WAN and test core workflows |
| TLS | Caddy config contract | Trust internal CA on managed devices |
| Audit | Append-only trigger | Verify actor/action/time and failed mutation |
| Backup | Paired age-encrypted PostgreSQL and Caddy TLS-state archive contract | Restore both archives to a clean server and verify records and TLS trust |
| Recovery | Runbook | Simulate server restart and disk restore |
| Upgrade | Checksummed migrations and versioned image selection | Backup, upgrade and compatibility rehearsal |
| Application rollback | Guarded image rollback script with readiness probe | Rehearse with the previous local image; verify database is not downgraded |
| Frontend | Local LAN UI modules and import graph in CI | Hospital IT verifies all roles/pages on target LAN; legacy pages remain pending |

A gate passes only when both automated and required hospital evidence are recorded. Use the [Hospital LAN Acceptance Sign-off](phase-5-hospital-signoff-template.md) to record target-host, two-ward, role, backup/restore and clinical workflow evidence. Until then, keep the service on a test LAN with synthetic data.
