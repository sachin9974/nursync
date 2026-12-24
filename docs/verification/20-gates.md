# Twenty Release Verification Gates

Each gate requires evidence tied to the release commit. Old-branch results do not count for this fresh implementation.

| # | Gate | Evidence |
|---:|---|---|
| 01 | JavaScript syntax | All modules parse |
| 02 | HTML validity | All pages structurally valid |
| 03 | CSS validity | Stylesheets pass validation |
| 04 | Import/dependency audit | Imports resolve; dependency graph recorded |
| 05 | Circular dependencies | No prohibited cycles |
| 06 | Duplicate code/initialization | No duplicate bootstraps or handlers |
| 07 | Orphan/unreachable code | Production modules reachable or explicitly excluded |
| 08 | Module contracts | Ownership and public contracts pass |
| 09 | Asset/performance budget | Agreed size/loading budgets pass |
| 10 | Navigation/routes | Authorized routes resolve; unauthorized routes deny |
| 11 | Authentication/session | Login, expiry, refresh, logout and revocation |
| 12 | Eight-role authorization | Positive and negative tests for every role |
| 13 | Super Admin aggregate-only | No row-level hospital/patient/staff access |
| 14 | Tenant isolation | Cross-hospital access denied |
| 15 | Database RLS | Read/write policy tests against real schema |
| 16 | Patient admission-to-discharge E2E | Admission, allocation, transfer and discharge |
| 17 | HR/onboarding E2E | ID, onboarding, documents and profile |
| 18 | Roster/attendance integration | Ward Incharge, Staff Nurse and separate NS views |
| 19 | Handover/audit | Individual acknowledgement and history |
| 20 | Browser/deployment regression | Supported browsers, viewports, performance and deployment |

Security gate failure blocks release. NOT RUN or NOT IMPLEMENTED is never PASS. Report PASS/FAIL/BLOCKED/NOT RUN with evidence and commit SHA.
