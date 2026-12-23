# Nursing Handover Safe Module Extraction Plan

Status: In progress — pure helper/view-model modules have already been extracted and are imported by the page controller; shared context, role-based lazy loading and browser-baselined presentation extraction remain pending.
Branch: `architecture/nursync-modular-foundation`
Clinical safety rule: Preserve all current handover data, authorization, validation, acknowledgement, alert, audit and submission behavior.

## 1. Why this page is the next performance candidate

CI source-weight audit measured:

- `nursing-handover.js`: 106,785 bytes as a single page entry module.
- Full initial JavaScript graph: 115,708 bytes across 6 modules.
- Initial CSS graph: 44,642 bytes across 3 files.
- Combined JavaScript + CSS source: 160,350 bytes.

Static inspection found 56 top-level function declarations, extensive shared mutable page state, and role-specific paths for Staff Nurse versus nursing leaders. The page also has one one-second interval for due-countdown refresh. These are candidates for profiling and modular extraction, not proof that they cause the observed browser stutter.

## 2. Current role split already present in behavior

The bootstrap authenticates the session and profile, then branches:

- `staff_nurse`: validates active nursing staff profile, loads today's duty/ward context, assigned ward admissions and staff dashboard summary; exposes patient handover, medication and acknowledgement workflows.
- `nursing_supervisor`, `deputy_superintendent`, `nursing_superintendent`: enters the leader alert/monitor view and returns without loading the Staff Nurse ward workflow.
- Other roles: show the existing restricted-access message.

This existing branch is the safest future lazy-loading boundary. It must not be changed into a new role policy; backend RLS and existing role checks remain authoritative.

## 3. Existing extracted modules and remaining boundaries

The following helper modules are already implemented, imported by `js/nursing-handover.js`, and covered by focused tests: `handover-utils.js`, `due-countdown.js`, `clinical-suggestions.js`, `clinical-validation.js`, `dom-utils.js`, `navigation.js`, `clinical-renderer.js`, `history-utils.js`, `medicine-utils.js`, `sbar-utils.js`, `admission-view-model.js`, `alert-view-model.js`, `incoming-review-view-model.js`, and `leader-view-model.js`. Data access is also separated into `js/application/use-cases/nursing-handover-workflows.js` and `js/data/nursing-handover-repository.js`.

The remaining boundaries below are proposals for further safe extraction; they must not duplicate the existing helpers.

| Module | Responsibility | State/dependencies |
|---|---|---|
| `handover-bootstrap.js` | Session/profile validation, sidebar/logout, role dispatch | Auth adapter; creates one page context |
| `handover-context.js` | Shared state and injected dependencies | Profile, staff, duty, selected admission, current handover, maps and caches |
| `handover-ui.js` | Tabs, view switching, notices, safe text rendering, empty states | DOM references and callbacks to active role view |
| `handover-clinical-fields.js` | Clinical field setup, SBAR autofill, field serialization/rehydration, validation | Context, clinical form DOM, approved static suggestion catalog |
| `handover-medication.js` | Medication catalog search, risk color display and due countdown display | Context, medication form DOM; no prescribing/recommendation behavior |
| `handover-staff-workflow.js` | Ward admissions, draft lookup, patient/ward handover save and submit | Supabase adapter, context, staff/duty/ward identity |
| `handover-receive.js` | Incoming handovers, clinical review and individual acknowledgements | Supabase adapter, context and existing acknowledgement workflow |
| `handover-history.js` | History, event and patient/staff labels | Supabase adapter and context |
| `handover-leader-view.js` | Leader overview, monitoring, alerts, escalation and resolution | Supabase adapter, profile context and leader-only DOM |

The exact file names may be adjusted after dependency mapping. Do not create these files as empty shells or duplicate existing logic.

## 4. Extraction order

### Step 0 — Browser baseline (mandatory before extraction)
- Capture cold and warm load timing on a representative mobile device/network.
- Record network request waterfall, long tasks, console errors and memory behavior.
- Test Staff Nurse and all three leader roles with authenticated accounts.
- Record current handover save, submit, receive, acknowledgement, history, alerts and logout outcomes.

### Step 1 — Pure helpers (substantially complete)
The existing helper/view-model modules above cover date/string utilities, static suggestions, validation, clinical rendering models, history lookups, medication metadata and leader/alert view models, with unit tests. Only extract additional pure helpers when a concrete duplication or testability gap is found. No Supabase calls or DOM side effects in this step.

### Step 2 — Shared context and UI adapters
Create a single context instance and pass it to modules. Avoid circular imports by injecting callbacks for view switching and error reporting. Do not create a second Supabase client or another auth listener.

### Step 3 — Role-based lazy loading
After authenticated profile validation:
- Staff Nurse imports clinical fields, medication, staff workflow, receive and history modules.
- Nursing leaders import leader monitor/alert modules only.
- Common shell/navigation stays small and shared.

Do not change the role allowlist or role permissions. Do not make hidden UI controls the authorization boundary.

### Step 4 — Data access extraction (partially complete)
The current handover use-case and repository boundaries already contain the main persistence operations. Only after behavior-preserving module tests, move remaining repeated query construction into named adapters. Preserve every existing hospital/ward/staff filter, selected column, limit, ordering, error path and write payload. Do not combine queries or alter RLS in this step.

### Step 5 — Timer and rendering profile
Profile `refreshDueCountdowns` before changing its cadence. If optimized, keep the same displayed due-time semantics and ensure timers are cleaned up when the view/page is no longer active. Avoid repeated whole-list DOM updates.

## 5. Required regression matrix

- Staff Nurse: no duty; scheduled duty; no active staff profile; assigned ward with no admissions; one/multiple admissions; draft restore; save patient handover; save common ward handover; submit; incoming review; individual acknowledgement; history.
- Nursing Supervisor: leader overview; alert list; acknowledge; escalation with required reason; denied access to Staff Nurse write UI.
- Deputy Superintendent: leader overview; monitoring; resolve alert; no Staff Nurse patient-write UI.
- Nursing Superintendent: leader overview and assigned monitoring; no unauthorized alert-resolution control.
- Negative tests: wrong hospital, wrong ward, wrong staff, inactive staff, missing duty, altered patient/admission identifiers, duplicate submission, failed audit event and failed network request.
- Check mobile sidebar, logout, back/refresh and browser console for every role.

## 6. Non-negotiable invariants

- Nursing handover is nursing staff handover only; it is not an HR/admin handover.
- Preserve existing role ownership and current patient/ward scoping.
- Do not weaken acknowledgement requirements or audit event recording.
- Do not introduce automatic retries for non-idempotent handover writes.
- Do not send clinical content through the in-process event bus or AI services.
- Do not add new tables, policies, RPCs, Edge Functions or FHIR exchange as part of a front-end split.
- Do not merge or deploy until authenticated browser regression and Super Admin aggregate-only security gates pass.

## 7. Go/no-go

Go only when a source-only extraction has matching unit tests, the eight-role dashboard regression remains green, the handover role matrix above passes, and measured browser performance shows no regression. If no measurable benefit appears, retain the simpler module boundary rather than splitting for architecture aesthetics.
