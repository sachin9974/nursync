# Role and Permission Baseline

Default deny. Exact resource/action policies are required before enabling write workflows.

| Role | Responsibility | Restriction |
|---|---|---|
| Super Admin | Aggregate hospital-level counts only | View-only; no tenant registry mutation, invitation, create/edit/delete/approve/reject, or identifiable patient/staff rows |
| Hospital Admin | Hospital structure and patient admission/transfer/discharge | No HR document verification by default |
| HR Manager | Nursing employee onboarding, ID reservation, document verification and nursing profiles | No patient admission or clinical record editing |
| Nursing Superintendent | Nursing leadership, Ward Incharge assignment, separate attendance oversight | No unrestricted HR/hospital administration |
| Deputy Superintendent | Delegated nursing management in assigned scope | No automatic full NS access |
| Nursing Supervisor (database role: `assistant_nursing_superintendent`) | Approved request-based nursing supervision and attendance oversight | No hospital-wide admin by default |
| Ward Incharge | Assigned ward roster, staff allocation and ward operations | No cross-ward access by default |
| Staff Nurse | Own profile, attendance, assigned duty and authorized patient work | No employee administration, admission or cross-hospital access |

Enforce permissions server-side and with database RLS. Resolve tenant membership from trusted identity. Super Admin aggregate views must not expose row-level clinical or staff records. Audit all privileged actions.
