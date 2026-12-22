# FHIR R4 Interoperability Boundary

## Target
Use HL7 FHIR R4 (4.0.1) as the interoperability contract while keeping NurSync a Nursing Management System (NMS), not an HMS or EHR replacement.

## Code foundation
`js/interoperability/fhir-r4-adapter.js` provides pure mappers for Organization, Location, Practitioner, PractitionerRole and Patient references. These constructors do not transmit, persist or synchronize patient data. Identifier systems and terminology must be supplied by the hospital integration profile.

## Candidate resource boundaries
- Practitioner / PractitionerRole: nursing professional identity and role representation.
- Organization / Location: hospital, building, floor, ward and unit references.
- Patient / Encounter: reference-only linkage when an authorized hospital workflow requires it.
- Task: candidate representation for assigned nursing operational work where the receiving profile supports it.
- Provenance / AuditEvent: provenance exchange only after privacy, retention and access rules are agreed.

## Activation requirements
Pin each integration to FHIR R4 and an exact implementation guide/profile. Preserve source identifiers, validate resource types/cardinality/terminology/references, enforce tenant scope server-side, minimize exchanged data and treat inbound resources as untrusted.

No FHIR server, external endpoint, PHI transfer or patient synchronization is enabled.
