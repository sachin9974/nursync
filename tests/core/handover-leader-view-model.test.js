import test from "node:test";
import assert from "node:assert/strict";
import { buildLeaderHandoverViewModel } from "../../js/features/nursing-handover/leader-view-model.js";

const records = [
  { id: "h1", handover_date: "2026-12-22", status: "submitted" },
  { id: "h2", handover_date: "2026-12-22", status: "completed" },
  { id: "h3", handover_date: "2026-12-21", status: "partially_acknowledged" }
];

test("counts today's handovers and pending patient and ward acknowledgements", () => {
  const result = buildLeaderHandoverViewModel(records,
    [{ id: "p1", handover_id: "h1" }, { id: "p2", handover_id: "h2" }, { id: "p3", handover_id: "h3" }],
    [{ handover_id: "h1" }, { handover_id: "h2" }],
    [{ handover_id: "h2", scope_type: "patient", handover_patient_id: "p2", acknowledged_at: "now" }],
    "2026-12-22");
  assert.equal(result.todayRecords.length, 2);
  assert.equal(result.pendingHandovers, 1);
  assert.equal(result.completedHandovers, 1);
  assert.equal(result.patientPending, 1);
  assert.equal(result.wardPending, 1);
});

test("returns active pending rows with their parent handover and excludes acknowledged rows", () => {
  const result = buildLeaderHandoverViewModel(records,
    [{ id: "p1", handover_id: "h1" }, { id: "p2", handover_id: "h1" }],
    [{ handover_id: "h1" }, { handover_id: "h2" }],
    [
      { handover_id: "h1", scope_type: "patient", handover_patient_id: "p2", acknowledged_at: "now" },
      { handover_id: "h2", scope_type: "ward", acknowledged_at: "now" }
    ],
    "2026-12-22");
  assert.deepEqual(result.pendingPatientRows.map(row => row.id), ["p1"]);
  assert.equal(result.pendingPatientRows[0].parent.id, "h1");
  assert.deepEqual(result.pendingWardRows.map(row => row.handover_id), ["h1"]);
});

test("does not count unacknowledged rows from previous dates in today's metrics", () => {
  const result = buildLeaderHandoverViewModel(records,
    [{ id: "p3", handover_id: "h3" }],
    [{ handover_id: "h3" }],
    [],
    "2026-12-22");
  assert.equal(result.patientPending, 0);
  assert.equal(result.wardPending, 0);
  assert.equal(result.pendingPatientRows.length, 1);
  assert.equal(result.pendingWardRows.length, 1);
});

test("handles empty and missing collections safely", () => {
  const result = buildLeaderHandoverViewModel(null, null, null, null, "2026-12-22");
  assert.equal(result.todayRecords.length, 0);
  assert.equal(result.pendingHandovers, 0);
  assert.equal(result.pendingPatientRows.length, 0);
});
