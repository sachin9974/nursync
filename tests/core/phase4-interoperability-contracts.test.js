import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const architecture = read("../../docs/architecture/phase-4-clinical-interoperability.md");
const patientWorkflow = read("../../docs/workflows/phase-4-patient-interoperability.md");
const eventWorkflow = read("../../docs/workflows/phase-4-event-lifecycle.md");
const security = read("../../docs/security/phase-4-fhir-security.md");

test("Phase 4 is explicitly FHIR R4 and remains an NMS, not an HMS", () => {
  assert.match(architecture, /FHIR version:\*\* R4 \(4\.0\.1\)/);
  assert.match(architecture, /Nursing Management System \(NMS\), not an HMS/);
  assert.match(architecture, /No clinical write-back is enabled by default/);
});

test("initial FHIR slice is limited to approved patient and encounter context", () => {
  for (const resource of ["Patient", "Encounter", "Organization", "Location"]) {
    assert.match(architecture, new RegExp(`\\b${resource}\\b`));
    assert.match(patientWorkflow, new RegExp(`\\b${resource}\\b`));
  }
  assert.match(architecture, /read-only inbound Patient, Encounter and Location/);
  assert.match(architecture, /billing, insurance, or finance/);
  assert.match(architecture, /prescriptions, medication orders/);
});

test("event integration defines durable idempotent delivery and recovery", () => {
  for (const term of ["inbox", "transactional outbox", "idempotency", "dead-letter", "reconciliation", "aggregate version"]) {
    assert.match((architecture + eventWorkflow).toLowerCase(), new RegExp(term.toLowerCase()));
  }
  assert.match(eventWorkflow, /At-least-once delivery/);
  assert.match(eventWorkflow, /tenantId.*server-derived/);
});

test("all existing roles retain strict clinical access boundaries", () => {
  for (const role of ["Super Admin", "Hospital Admin", "HR Manager", "Nursing Superintendent", "Deputy Superintendent", "Nursing Supervisor", "Ward Incharge", "Staff Nurse"]) {
    assert.ok(architecture.includes(role), `Missing role contract: ${role}`);
  }
  assert.match(architecture, /Super Admin \| No \| No patient-level access/);
  assert.match(security, /HR Manager queries patient context.*Deny/);
  assert.match(security, /Super Admin queries patient\/FHIR resource.*?Deny/);
  assert.match(security, /HR Manager queries patient context.*?Deny/);
  assert.match(architecture, /assistant_nursing_superintendent/);
});

test("tenant isolation, PHI minimization and synthetic-only testing are release gates", () => {
  assert.match(architecture, /One account remains linked to exactly one hospital/);
  assert.match(architecture, /two-hospital tests prove tenant isolation/);
  assert.match(architecture, /No production patient data is used in automated tests/);
  assert.match(security, /Do not place PHI in event envelopes/);
  assert.match(security, /Never accept hospitalId\/tenantId from a FHIR resource/);
});
