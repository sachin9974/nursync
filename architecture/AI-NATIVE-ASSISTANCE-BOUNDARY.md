# AI-Native Assistance Boundary

## Intended role
AI assistance in NurSync should support nursing operations and learning without becoming an autonomous clinical decision-maker. Initial use cases may include navigation help, policy/document search over hospital-approved material, non-clinical workflow explanations, and drafting administrative summaries for human review.

## Non-negotiable boundaries
- No diagnosis, triage, medication selection/dosing, treatment recommendation, or patient-specific clinical decision automation.
- No autonomous approval/rejection of staff requests, employee onboarding, document verification, attendance, or nursing handover.
- No access to patient/staff records unless a separately reviewed, least-privilege integration is approved by the hospital.
- No PHI or sensitive staff documents sent to an external model by default.
- Tenant, role, and purpose checks must be enforced server-side before any retrieval; UI visibility is not authorization.
- AI-generated content must be labelled as generated, cite approved source material where applicable, and require human review before it changes an operational record.
- Log the minimum necessary audit metadata; do not retain prompts or sensitive content beyond an approved retention policy.
- Provide a clear fallback to ordinary deterministic workflows when the AI service is unavailable or uncertain.

## Evaluation required before activation
Define approved use cases and prohibited prompts; conduct privacy/security review; test tenant isolation and prompt-injection resistance; evaluate factual accuracy against hospital-approved content; establish human review, audit, retention, and incident response; and obtain hospital-level approval.

## Current status
This is a design boundary only. No AI model, external endpoint, retrieval pipeline, patient-data access, or autonomous action is enabled by this change.

