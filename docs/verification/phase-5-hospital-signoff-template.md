# Phase 5 — Hospital LAN Acceptance Sign-off

> Use synthetic test records only. Do not enter live patient data until every mandatory gate passes and the hospital formally authorizes clinical use.

## Deployment record
- Hospital code:
- NurSync release/image tag:
- Server OS and version:
- Server CPU / RAM / storage:
- Static LAN IP and local DNS name:
- PostgreSQL migration version:
- Test date:
- Hospital IT test lead:
- Nursing Superintendent test lead:

## Mandatory acceptance gates

| Gate | Expected result | Result (Pass/Fail) | Evidence reference / notes |
|---|---|---|---|
| Clean installation | Install completes from approved offline bundle with WAN disconnected | | |
| Bundle integrity | SHA-256 checksum matches the transferred image bundle | | |
| TLS trust | Managed ward workstations trust the hospital's internal Caddy CA; no browser warning bypass | | |
| LAN isolation | Ward clients reach NurSync over LAN; PostgreSQL and Node API ports are not exposed to clients | | |
| WAN independence | Disconnect internet; login and core local workflows continue over LAN | | |
| Shared ward data | Ward A creates a synthetic update; Ward B sees it after refresh without internet | | |
| One-hospital boundary | A user cannot access another hospital or switch hospital context | | |
| Role authorization | All eight approved roles pass positive and negative permission tests | | |
| Super Admin privacy | Aggregate and department counts only; no patient names, identifiers or patient endpoints | | |
| Patient census | Search, ward/bed assignment, transfer and discharge behave correctly with synthetic records | | |
| Bed conflict | An occupied bed cannot be allocated to a second patient | | |
| Roster | M/G/E/N/OFF roster rules and assigned-ward restrictions work | | |
| Attendance | Check-in/out, late-after-shift-start status and role-scoped history work | | |
| Handover | Patient-wise and common-ward fields persist; each recipient acknowledgement is individually recorded | | |
| Audit | Clinical changes and acknowledgements produce append-only audit records | | |
| Backup | Database and Caddy TLS state produce two age-encrypted archives | | |
| Restore | Both archives restore to a clean test server; login, synthetic records and TLS trust are verified | | |
| Application rollback | Previous approved image restores readiness without database downgrade | | |
| Recovery | Server restart and LAN reconnect recover service without data loss beyond hospital-approved RPO | | |

## Role test coverage
Record one positive and one negative authorization test for each role.

| Role | Positive test | Negative test | Evidence |
|---|---|---|---|
| Super Admin | Aggregate-only summary | Patient-level endpoint denied | |
| Hospital Admin | Hospital setup and approved administration | Cannot assign Ward Incharge | |
| HR Manager | Staff Nurse directory, invitation and password-reset scope | Cannot view patient census or manage nursing leadership | |
| Nursing Superintendent | Hospital-wide nursing oversight and Ward Incharge assignment | Cannot access another hospital | |
| Deputy Superintendent | Delegated nursing and roster workflow | Cannot assign Ward Incharge | |
| Nursing Supervisor (assistant_nursing_superintendent) | Delegated nursing workflow | Cannot access another hospital | |
| Ward Incharge | Own ward roster, patients and attendance scope | Other ward records denied | |
| Staff Nurse | Own roster, assigned patients and own attendance | Unassigned patient/ward records denied | |

## Approval

- [ ] All mandatory gates passed.
- [ ] No unresolved critical/high security findings.
- [ ] Backup and restore evidence retained by hospital IT.
- [ ] Hospital Nursing Superintendent approves the tested nursing workflows.
- [ ] Hospital IT accepts server, LAN, TLS, backup, restore and recovery ownership.

**Hospital IT representative:**  
**Role:**  
**Date:**  
**Signature / approval reference:**  

**Nursing Superintendent:**  
**Date:**  
**Signature / approval reference:**  

**Release decision:** TEST ONLY / APPROVED FOR CONTROLLED CLINICAL PILOT

Do not select the clinical-pilot approval unless every mandatory gate is passed and the hospital has completed its own clinical safety review.
