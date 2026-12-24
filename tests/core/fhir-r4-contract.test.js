import test from "node:test";
import assert from "node:assert/strict";
import {
  FHIR_R4_CONTRACT,
  validateFhirR4Resource,
  createIntegrationEvent,
  createIdempotencyKey
} from "../../js/integration/fhir-r4-contract.js";

const tenant = { tenantId: "hospital-a", sourceTenantId: "hospital-a" };

test("FHIR R4 allowlist is limited to the approved initial resources", () => {
  assert.equal(FHIR_R4_CONTRACT.version, "4.0.1");
  assert.deepEqual([...FHIR_R4_CONTRACT.inboundResourceTypes].sort(), ["Encounter", "Location", "Organization", "Patient"]);
});

test("valid Patient requires a stable hospital-scoped identifier", () => {
  const patient = { resourceType: "Patient", id: "p-1", identifier: [{ system: "urn:hospital-a:mrn", value: "MRN-1" }] };
  assert.equal(validateFhirR4Resource(patient, tenant).valid, true);
  assert.equal(validateFhirR4Resource({ ...patient, identifier: [] }, tenant).code, "MISSING_PATIENT_IDENTIFIER");
});

test("Encounter requires valid status and a Patient reference", () => {
  const encounter = { resourceType: "Encounter", id: "e-1", status: "in-progress", subject: { reference: "Patient/p-1" } };
  assert.equal(validateFhirR4Resource(encounter, tenant).valid, true);
  assert.equal(validateFhirR4Resource({ ...encounter, subject: { reference: "Patient/" } }, tenant).code, "INVALID_ENCOUNTER_SUBJECT");
  assert.equal(validateFhirR4Resource({ ...encounter, status: "active" }, tenant).code, "INVALID_ENCOUNTER_STATUS");
});

test("resource type, trusted tenant and version boundaries fail closed", () => {
  assert.equal(validateFhirR4Resource({ resourceType: "MedicationRequest", id: "x" }, tenant).code, "UNSUPPORTED_RESOURCE_TYPE");
  assert.equal(validateFhirR4Resource({ resourceType: "Patient", id: "p", identifier: [{system:"x",value:"y"}] }, {tenantId:"hospital-a",sourceTenantId:"hospital-b"}).code, "CROSS_TENANT_RESOURCE");
  assert.equal(validateFhirR4Resource({ resourceType: "Patient", id: "p" }, {}).code, "MISSING_TRUSTED_TENANT");
  assert.equal(validateFhirR4Resource({ resourceType: "Patient", id: "p", identifier: [{system:"x",value:"y"}], fhirVersion:"5.0.0" }, tenant).code, "UNSUPPORTED_FHIR_VERSION");
});

test("integration event derives tenant from trusted context and excludes raw PHI payload", () => {
  const event = createIntegrationEvent({
    eventId:"evt-1", eventType:"external.encounter.admitted", schemaVersion:1,
    tenantId:"attacker-tenant", aggregateType:"encounter", aggregateId:"e-1",
    aggregateVersion:1, occurredAt:"2026-12-24T10:00:00Z",
    sourceSystem:"hms-a", patientName:"Do not copy", rawPayload:{name:"Do not copy"}
  }, {tenantId:"hospital-a", receivedAt:"2026-12-24T10:00:01Z"});
  assert.equal(event.tenantId, "hospital-a");
  assert.equal("patientName" in event, false);
  assert.equal("rawPayload" in event, false);
  assert.equal(Object.isFrozen(event), true);
});

test("event rejects unapproved types and missing aggregate versions", () => {
  const base = {eventId:"evt",eventType:"external.patient.created",schemaVersion:1,aggregateType:"patient",aggregateId:"p-1",aggregateVersion:1,occurredAt:"2026-12-24T10:00:00Z",sourceSystem:"hms"};
  assert.throws(() => createIntegrationEvent({...base,eventType:"external.patient.deleted"},{tenantId:"hospital-a"}), /allowlisted/);
  assert.throws(() => createIntegrationEvent({...base,aggregateVersion:0},{tenantId:"hospital-a"}), /aggregateVersion/);
});

test("idempotency key is stable, tenant-scoped and safely encoded", () => {
  const input = {tenantId:"hospital-a",sourceSystem:"hms/a",resourceType:"Patient",resourceId:"p:1",version:"4"};
  assert.equal(createIdempotencyKey(input), createIdempotencyKey(input));
  assert.notEqual(createIdempotencyKey(input), createIdempotencyKey({...input,tenantId:"hospital-b"}));
  assert.ok(createIdempotencyKey(input).includes("%2F"));
});
