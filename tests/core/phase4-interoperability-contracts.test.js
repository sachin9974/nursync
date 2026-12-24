import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const architecture = read("../../docs/architecture/phase-4-clinical-interoperability.md");
const patientWorkflow = read("../../docs/workflows/phase-4-patient-interoperability.md");
const eventWorkflow = read("../../docs/workflows/phase-4-event-lifecycle.md");
const security = read("../../docs/security/phase-4-fhir-security.md");
const deployment = read("../../docs/deployment/phase-4-on-premise-runbook.md");
const acceptance = read("../../docs/verification/phase-4-offline-acceptance.md");

test("Phase 4 is offline-first, on-premise and remains an NMS, not an HMS", () => {
  assert.match(architecture, /Offline-First Hospital Architecture/);
  assert.match(architecture, /hospital-owned on-premise local server/i);
  assert.match(architecture, /Nursing Management System \(NMS\), not an HMS/);
  assert.match(architecture, /internet is optional/i);
  assert.match(architecture, /FHIR R4.*optional future adapter/i);
  assert.match(architecture, /GitHub Pages.*cannot provide this on-premise/i);
});

test("all wards share one local authority without per-device writable databases", () => {
  assert.match(architecture, /same current hospital data/i);
  assert.match(architecture, /local application service/i);
  assert.match(architecture, /single writer\/authority/i);
  assert.match(architecture, /No independent writable patient database on every workstation/i);
  assert.match(patientWorkflow, /Two ward clients on one LAN see each other's committed changes/);
  assert.match(patientWorkflow, /No independent workstation database/i);
});

test("internet outage does not interrupt core local nursing workflows", () => {
  for (const workflow of ["login", "nursing census", "roster", "attendance", "nursing handover"]) {
    assert.match(architecture.toLowerCase(), new RegExp(workflow.toLowerCase()));
  }
  assert.match(architecture, /Internet unavailable; LAN and local server healthy \| Core nursing workflows continue normally/);
  assert.match(acceptance, /OFF-001/);
  assert.match(acceptance, /LAN-001/);
  assert.match(deployment, /Internet outage procedure/);
});

test("local event delivery is durable, idempotent and conflict-safe", () => {
  for (const term of ["idempotency", "aggregate version", "transaction", "quarantined", "audit"]) {
    assert.match((architecture + eventWorkflow).toLowerCase(), new RegExp(term.toLowerCase()));
  }
  assert.match(eventWorkflow, /successful nursing action means the local database transaction has committed durably/i);
  assert.match(eventWorkflow, /Concurrent edits return a conflict/);
  assert.match(eventWorkflow, /No cloud queue, cloud event bus or external webhook is required/i);
});

test("all eight existing roles retain strict clinical access boundaries", () => {
  for (const role of ["Super Admin", "Hospital Admin", "HR Manager", "Nursing Superintendent", "Deputy Superintendent", "Nursing Supervisor", "Ward Incharge", "Staff Nurse"]) {
    assert.ok(architecture.includes(role), `Missing role contract: ${role}`);
  }
  assert.match(architecture, /Super Admin remains aggregate-only/i);
  assert.match(architecture, /HR Manager must not receive patient\/encounter access/i);
  assert.match(architecture, /assistant_nursing_superintendent/);
  assert.match(security, /HR Manager requests patient context.*Deny/);
  assert.match(security, /Super Admin requests patient-level data.*Deny/);
});

test("tenant isolation, privacy and offline security are release gates", () => {
  assert.match(architecture, /One account remains linked to exactly one hospital/);
  assert.match(architecture, /two-hospital tests prove tenant isolation/);
  assert.match(architecture, /No production patient data is used in automated tests/);
  assert.match(security, /never trust a browser-supplied hospital ID/i);
  assert.match(security, /Do not store authentication secrets or authoritative patient data in browser local storage/i);
  assert.match(security, /Optional off-site backup is disabled by default/i);
});

test("hospital IT deployment, backup, restore and acceptance gates are documented", () => {
  assert.match(deployment, /Hospital IT owns/i);
  assert.match(deployment, /backup destination/i);
  assert.match(deployment, /Update and rollback procedure/i);
  assert.match(acceptance, /Do not call Phase 4 production-ready until all required tests are implemented/i);
  assert.match(architecture, /backup restore is tested and documented/i);
});
