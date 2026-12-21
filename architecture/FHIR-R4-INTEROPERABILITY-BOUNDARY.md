# FHIR R4 Interoperability Boundary

## Target
Use HL7 FHIR R4 as the interoperability contract for future integrations while keeping NurSync a Nursing Management System (NMS), not an HMS or an EHR replacement.

## Candidate resource boundaries
- Practitioner / PractitionerRole: nursing professional identity and role representation, subject to hospital-owned identity governance.
- Organization / Location: hospital, building, floor, ward, and unit references.
- Patient: reference-only linkage where a hospital-authorized workflow requires it; do not duplicate a hospital's patient master by default.
- Encounter: reference-only clinical context when supplied by an authorized hospital system.
- Task: candidate representation for assigned nursing operational work where the receiving system's profile supports it.
- Provenance / AuditEvent: provenance and audit exchange only after privacy, retention, and access rules are agreed.

## Mapping rules
- Pin the implementation to FHIR R4 (4.0.1) and declare the exact implementation guide/profile for each integration.
- Preserve source-system identifiers and assign explicit identifier systems; never match people or patients by display name alone.
- Keep hospital tenant boundaries explicit in every integration mapping and server-side authorization decision.
- Validate resource type, profile, cardinality, terminology bindings, references, and required identifiers before exchange.
- Use terminology mappings for local ward, shift, duty, and nursing workflow codes; do not invent standard codes.
- Minimize exchanged data and avoid sending documents or patient details unless the receiving workflow is explicitly authorized.
- Treat inbound FHIR as untrusted input; validate and audit it before persistence.

## Not included
No FHIR server, external endpoint, PHI transfer, patient-data synchronization, or production adapter is enabled by this document. Concrete mappings require hospital stakeholder review, a selected FHIR implementation guide, conformance examples, and security testing.

