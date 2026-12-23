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


test("leader monitoring rows group patients and ward data without repeated lookups", async () => {
  const { buildLeaderMonitoringRows } = await import("../../js/features/nursing-handover/leader-view-model.js");
  const records = [
    { id: "h1", handover_date: "2026-12-22", ward: { ward_name: "ICU" } },
    { id: "h2", handover_date: "2026-12-21", ward: [{ ward_name: "General" }] }
  ];
  const patients = [
    { id: "p1", handover_id: "h1", patient_snapshot: { patient_name: "A" } },
    { id: "p2", handover_id: "h1", patient_snapshot: { patient_name: "B" } }
  ];
  const wards = [{ handover_id: "h1", status: "recorded" }];
  const acknowledgements = [
    { handover_id: "h1", scope_type: "patient", handover_patient_id: "p1", acknowledged_at: "2026-12-22T01:00:00Z" },
    { handover_id: "h1", scope_type: "ward", acknowledged_at: "2026-12-22T01:00:00Z" }
  ];
  const view = buildLeaderMonitoringRows(records, patients, wards, acknowledgements);
  assert.equal(view.handoverRows.length, 2);
  assert.deepEqual(view.handoverRows[0].patients.map(row => [row.id, row.acknowledged]), [["p1", true], ["p2", false]]);
  assert.equal(view.handoverRows[0].ward.acknowledged, true);
  assert.equal(view.handoverRows[1].patients.length, 0);
  assert.equal(view.wardProgressRows[0].parent.id, "h1");
  assert.equal(view.wardProgressRows[0].acknowledged, true);
});

test("leader monitoring rows safely handle missing collections and parents", async () => {
  const { buildLeaderMonitoringRows } = await import("../../js/features/nursing-handover/leader-view-model.js");
  const view = buildLeaderMonitoringRows(null, null, [{ handover_id: "missing" }], null);
  assert.deepEqual(view.handoverRows, []);
  assert.equal(view.wardProgressRows[0].parent, null);
  assert.equal(view.wardProgressRows[0].acknowledged, false);
});

test("nurse dashboard summary preserves pending and active alert count rules", async () => {
  const { buildNurseDashboardSummary } = await import("../../js/features/nursing-handover/leader-view-model.js");
  const summary = buildNurseDashboardSummary([
    { status: "submitted" },
    { status: "partially_acknowledged" },
    { status: "acknowledged" },
    { status: "draft" }
  ], [
    { severity: "critical", status: "open", due_at: "2026-12-21T23:00:00Z" },
    { severity: "critical", status: "escalated", due_at: "2026-12-22T02:00:00Z" },
    { severity: "high", status: "open", due_at: null },
    { severity: "critical", status: "resolved", due_at: "2026-12-21T20:00:00Z" }
  ], Date.parse("2026-12-22T00:00:00Z"));
  assert.deepEqual(summary, {
    pendingHandovers: 2,
    criticalAlerts: 2,
    openAlerts: 2,
    escalatedAlerts: 1,
    overdueAlerts: 1
  });
});

test("nurse dashboard summary safely handles empty collections", async () => {
  const { buildNurseDashboardSummary } = await import("../../js/features/nursing-handover/leader-view-model.js");
  assert.deepEqual(buildNurseDashboardSummary(null, null, 0), {
    pendingHandovers: 0, criticalAlerts: 0, openAlerts: 0, escalatedAlerts: 0, overdueAlerts: 0
  });
});

test("today handover progress selects newest patient records and latest ward handover", async () => {
  const { buildTodayHandoverProgress } = await import("../../js/features/nursing-handover/leader-view-model.js");
  const handovers = [
    { id: "old", status: "submitted", created_at: "2026-12-21T08:00:00Z" },
    { id: "new", status: "draft", created_at: "2026-12-22T08:00:00Z" }
  ];
  const patients = [
    { id: "p-old", handover_id: "old", admission_id: "ad-1" },
    { id: "p-new", handover_id: "new", admission_id: "ad-1" },
    { id: "p-other", handover_id: "old", admission_id: "ad-2" }
  ];
  const wards = [{ handover_id: "old" }, { handover_id: "new" }];
  const acks = [{ scope_type: "patient", handover_patient_id: "p-new" }, { scope_type: "ward", handover_id: "new" }];
  const events = [{ id: "q1", target_id: "p-new", event_type: "clarification_requested" }];
  const view = buildTodayHandoverProgress(handovers, patients, wards, acks, events);
  assert.deepEqual(view.patientProgress, [
    { admissionId: "ad-1", acknowledged: true, label: "Clarification pending" },
    { admissionId: "ad-2", acknowledged: false, label: "Awaiting acknowledgement" }
  ]);
  assert.equal(view.latestWard.handover_id, "new");
  assert.equal(view.wardProgress, "Common ward handover acknowledged.");
});

test("today handover progress safely handles empty data", async () => {
  const { buildTodayHandoverProgress } = await import("../../js/features/nursing-handover/leader-view-model.js");
  assert.deepEqual(buildTodayHandoverProgress(null, null, null, null, null), {
    patientProgress: [], wardProgress: null, latestWard: null
  });
});
