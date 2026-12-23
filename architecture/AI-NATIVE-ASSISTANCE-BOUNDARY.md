# AI-Native Assistance Boundary

## Intended role
AI assistance may support navigation, policy/document search over hospital-approved non-clinical material, workflow explanations and administrative drafting for human review. It must not become an autonomous clinical decision-maker.

## Non-negotiable boundaries
- No diagnosis, triage, medication selection/dosing, treatment recommendation or patient-specific clinical decision automation.
- No autonomous approval/rejection of staff requests, onboarding, document verification, attendance or nursing handover.
- No patient records, staff records, clinical notes or sensitive staff documents sent to an external model by default.
- Tenant, role and purpose checks must be enforced server-side before retrieval.
- Generated content must be labelled, cite approved sources where applicable and require human review before operational use.
- Log minimum necessary audit metadata and provide deterministic fallback.

## Code foundation
`js/ai/approved-knowledge-context.js` builds a context only from explicitly approved, same-tenant policy, procedure, workflow-guide or FAQ content. It rejects mismatched tenant IDs and unapproved or clinical-note content. This is a context validator only; it does not call a model or retrieve documents.

## Activation requirements
Approved use cases, privacy/security review, tenant isolation and prompt-injection tests, source accuracy evaluation, human review, audit/retention policy and hospital approval are required before a model or retrieval pipeline is enabled.
