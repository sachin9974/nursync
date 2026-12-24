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

test("Phase 4 is offline-first, on-premise and remains an NMS", () => {
  assert.match(architecture, /Offline-First Hospital Architecture/);
  assert.match(architecture, /Hospital-owned on-premise local server/);
  assert.match(architecture, /Nursing Management System \(NMS\), not an HMS/);
  assert.match(architecture, /internet is optional/);
  assert.match(architecture, /FHIR\/HMS interoperability is an optional future adapter/);
  assert.match(architecture, /static GitHub Pages website alone cannot provide this on-premise/i);
});

test("all wards use one local server and one local database", () => {
  assert.match(architecture, /same current hospital data through one local server/);
  assert.match(architecture, /local database is the sole write authority/i);
  assert.match(architecture, /No independent writable patient database on every workstation/);
  assert.match(patientWorkflow, /All wards connected to the same healthy hospital LAN/);
  assert.match(acceptance, /LAN-001/);
  assert.match(acceptance, /Ward A creates synthetic census entry.*Ward B sees committed entry/);
});

test("internet outage does not interrupt core local nursing workflows", () => {
  for (const workflow of ["staff login", "patient nursing census", "duty roster", "attendance", "nursing handover"]) {
    assert.ok(architecture.includes(workflow), `Missing offline workflow: ${workflow}`);
  }
  assert.match(architecture, /Internet unavailable; LAN and local server healthy/);
  assert.match(acceptance, /OFF-001/);
  assert.match(deployment, /Internet outage procedure/);
});

test("local event delivery is durable, idempotent and conflict-safe", () => {
  for (const term of ["idempotency", "aggregate version", "transaction", "quarantined", "audit"]) {
    assert.match((architecture + eventWorkflow).toLowerCase(), new RegExp(term.toLowerCase()));
  }
  assert.match(eventWorkflow, /local database transaction has committed durably/i);
  assert.match(eventWorkflow, /Concurrent edits return a conflict/);
  assert.match(eventWorkflow, /No cloud queue, cloud event bus or external webhook is required/);
});

test("the existing eight roles and clinical access boundaries are preserved", () => {
  for (const role of ["super_admin", "hospital_admin", "hr_manager", "nursing_superintendent", "deputy_superintendent", "assistant_nursing_superintendent", "ward_incharge", "staff_nurse"]) {
    assert.ok(architecture.includes(role), `Missing role contract: ${role}`);
  }
  assert.match(architecture, /Super Admin remains aggregate-only/);
  assert.match(architecture, /HR Manager must not receive patient\/encounter access/);
  assert.match(security, /HR Manager receives no patient\/encounter access/);
  assert.match(security, /Super Admin remains aggregate-only/);
});

test("tenant isolation, privacy and offline security are release gates", () => {
  assert.match(architecture, /One account is attached to one hospital only/);
  assert.match(architecture, /exactly one hospital tenant/);
  assert.match(architecture, /No production patient data is used in automated tests/);
  assert.match(security, /never trust a browser-supplied hospital ID/i);
  assert.match(security, /Do not store authentication secrets or authoritative patient data in browser local storage/i);
  assert.match(security, /Optional off-site backup is disabled by default/i);
});

test("hospital IT deployment, backup, restore and acceptance gates are documented", () => {
  assert.match(deployment, /Hospital owns and operates its local infrastructure/i);
  assert.match(deployment, /backup destination/i);
  assert.match(deployment, /Update and rollback procedure/i);
  assert.match(acceptance, /Do not call Phase 4 production-ready until all required tests are implemented/i);
  assert.match(architecture, /Backup restore is tested and documented/i);
});
