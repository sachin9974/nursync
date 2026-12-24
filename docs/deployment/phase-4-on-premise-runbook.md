# Phase 4 — Hospital On-Premise Deployment Runbook

**Audience:** Hospital IT / authorized deployment engineer  
**Ownership:** Hospital owns and operates its local infrastructure. NurSync vendor supplies versioned application releases and documented support boundaries.

## 1. Deployment outcome

Install one NurSync application service and one local database for one hospital. Ward workstations, nursing stations and approved mobile/tablet devices connect over the hospital's private LAN/Wi-Fi. The deployment must continue core nursing operations without internet.

This runbook is a deployment specification, not a claim that a production-ready installer or server package has already been delivered.

## 2. Minimum topology

- One hospital-controlled physical or virtual server, sized after expected concurrent users, patient census, document volume and retention are assessed.
- Local database and protected document storage on hospital-controlled disks.
- Separate backup target; do not keep the only backup on the same disk as the live database.
- Hospital LAN/Wi-Fi with stable local addressing and network segmentation.
- UPS for server and essential network equipment.
- Ward clients use a browser and the hospital's local NurSync URL; no direct database access.
- Internet is optional and is not required for login or nursing workflows.

Do not publish a universal CPU/RAM/storage specification without a hospital workload assessment.

## 3. Pre-install checklist

Hospital IT confirms:
- Server ownership, physical access control and supported operating environment.
- Static IP or reserved DHCP address and local DNS name.
- LAN reachability from every ward that will use NurSync.
- Firewall allows only required client-to-application traffic and blocks direct database access from clients.
- TLS certificate trusted by managed hospital devices.
- Database, document and backup storage capacity.
- UPS and graceful shutdown behavior.
- Hospital time zone, clock synchronization source and monitoring.
- Backup retention, encryption-key custody, restore operator and recovery targets.
- Named hospital owner for local accounts, emergency access and incident escalation.

## 4. Installation and provisioning sequence

1. Verify release signature/checksum and compatibility notes.
2. Confirm a clean server and capture pre-install inventory.
3. Install the supported local application service and database using the versioned hospital deployment package.
4. Configure one immutable hospital installation identity; do not allow multi-hospital switching.
5. Configure local TLS, database credentials, protected document storage and audit storage.
6. Create the first Hospital Admin through a controlled, audited provisioning process.
7. Configure the existing role set only; no new role is introduced by deployment.
8. Configure local backup destination and verify a test backup.
9. Run health checks, restore smoke test and LAN client connectivity test.
10. Complete acceptance tests with synthetic data before any production patient information is entered.

Secrets must be generated per hospital, stored outside source control and never copied into browser assets.

## 5. Daily and periodic operations

Hospital IT is responsible for:
- Monitoring server, database, disk capacity, UPS and LAN health.
- Reviewing backup success and failed backup alerts.
- Performing scheduled restore drills.
- Applying signed application updates during approved maintenance windows.
- Rotating credentials and certificates.
- Managing server OS/security updates and physical access.
- Retaining and protecting audit records according to hospital policy.
- Documenting incidents, recovery actions and downtime.

Nursing users are responsible for accurate workflow entries and reporting incorrect or unavailable data through hospital channels. Vendor support is not a substitute for hospital infrastructure ownership.

## 6. Internet outage procedure

If internet is unavailable but LAN and local server are healthy:
1. Continue local NurSync sign-in and permitted nursing workflows.
2. Do not switch to personal hotspots or external cloud copies of patient data.
3. Record and report any local service or LAN issue separately.
4. Optional updates/remote support remain paused until hospital approval and connectivity return.

## 7. Local server or LAN outage procedure

1. UI must show service unavailable and must not claim failed writes succeeded.
2. Nursing staff follow the hospital's approved downtime documentation process.
3. Hospital IT checks power, UPS, network, application service, database and disk health in that order.
4. Restore from backup only under the approved recovery plan; do not overwrite a healthy database with an older backup.
5. Reconcile downtime records through an authorized, audited workflow after service restoration.
6. Confirm all wards see the restored current state before declaring recovery complete.

## 8. Update and rollback procedure

- Schedule maintenance with nursing leadership and hospital IT.
- Verify release signature, compatibility, migration notes and rollback path.
- Take and verify a pre-update backup.
- Apply update to a staging/test installation first where available.
- Apply during approved window; verify login, roles, census, roster, attendance, handover, audit and backup.
- If verification fails, stop further rollout and execute documented rollback/restore.
- Never auto-deploy to a live hospital during a shift.

## 9. Vendor support boundary

Optional remote support is disabled by default. It requires hospital approval, named operator, time-limited access, least privilege, session audit and revocation at end of support. Patient data must not be copied to vendor systems unless the hospital has separately approved a lawful, secure support process.

## 10. Go-live sign-off

Hospital IT and nursing leadership jointly sign off:
- LAN access from every participating ward.
- Internet-disconnected local login and core workflow test.
- Role/ward isolation tests.
- Backup and successful restore drill.
- Downtime procedure and manual reconciliation.
- Update/rollback plan.
- Named operational owner and escalation contacts.
