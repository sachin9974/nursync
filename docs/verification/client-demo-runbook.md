# NurSync client demo runbook

This is a synthetic-data demonstration of the offline-first Nursing Management System. It is not a hospital installation and must never be used for patient care.

## Start the demo

1. Check out the draft branch `deployment/nursync-phase-5-on-premise-runtime`.
2. Ensure Docker Engine, Docker Compose and OpenSSL are available.
3. From the repository root run:

   ```sh
   sh on-premise/demo-start.sh
   ```

4. Open `https://localhost`.
5. If the browser warns about the local certificate, import and trust `on-premise/demo-root-ca.crt` on this demo computer.
6. The first start prints one-time, randomly generated login credentials for all eight roles. Save them securely and change passwords after sign-in. They are not printed again on later starts.

The demo uses a separate Docker Compose project named `nursync-demo`, binds to `127.0.0.1` only and stores its generated secrets in the ignored file `on-premise/.demo.env`. It does not alter the production `.env` or the existing GitHub Pages application.

## Suggested client walkthrough

| Order | Login role | Demonstration |
|---|---|---|
| 1 | Super Admin | Show hospital-level totals and department-wise patient counts. Confirm the view is read-only and contains no patient-level details. |
| 2 | Hospital Admin | Show departments, wards, floors, rooms, beds, synthetic patient census and nursing staff allocation. |
| 3 | HR Manager | Reserve an Employee ID, assign it to a Staff Nurse, open Nursing Profiles, review uploaded documents and manage leave requests. |
| 4 | Staff Nurse | Complete the Nursing Profile, upload the required documents, submit it to HR, view assigned patients, own attendance, handover and leave. |
| 5 | HR Manager | Approve/reject documents, return a profile for correction, then approve it only after all required documents are approved. |
| 6 | Nursing Superintendent | Show ward assignments, Ward Incharge assignment, separate Staff Nurse/Ward Incharge attendance, roster and handover status. |
| 7 | Deputy Superintendent / Nursing Supervisor | Show the role-scoped nursing operations available to each account. |
| 8 | Ward Incharge | Show assigned-ward patients, roster and staff attendance/check-in status. |

All patient names, staff accounts, attendance, handover and documents are synthetic demonstration records.

## Offline demonstration

You may disconnect the computer from the Internet while keeping the local Docker services running, then repeat sign-in and local workflows. This demonstrates single-computer local operation only; it does not replace the formal two-ward hospital LAN, power-failure, backup/restore or security acceptance tests.

## Stop the demo

Run:

```sh
sh on-premise/demo-stop.sh
```

This stops the local containers but preserves the synthetic demo database, generated credentials and local certificate for the next demonstration.

## Safety boundary

- Do not import real patient, staff or hospital data into this demo.
- Do not expose this localhost demo to the public Internet.
- Do not present automated CI results as proof of clinical production readiness.
- The production/hospital deployment must use the standard hospital-owned installation process, hospital-specific secrets, backup recipient and formal IT/Nursing acceptance.
