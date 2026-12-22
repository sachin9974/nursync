import test from "node:test";
import assert from "node:assert/strict";
import {
  filterHandoverHistory,
  selectVisibleHandoverEvents,
  getAnsweredClarificationIds,
  getClarificationState
} from "../../js/features/nursing-handover/history-utils.js";

const staffLabels = new Map([
  ["out-1", "Asha · NUR-001"],
  ["in-1", "Riya · NUR-002"]
]);
const patientLabels = new Map([
  ["h-1", "Patient Alpha · P-101 · Bed 4"],
  ["h-2", "Patient Beta · P-102 · Bed 7"]
]);
const handovers = [
  {
    id: "h-1",
    handover_date: "2026-12-21",
    status: "submitted",
    outgoing_staff_id: "out-1",
    incoming_staff_id: "in-1",
    ward: [{ ward_name: "ICU" }]
  },
  {
    id: "h-2",
    handover_date: "2026-12-22",
    status: "draft",
    outgoing_staff_id: "out-2",
    incoming_staff_id: null,
    ward: { ward_name: "General Ward" }
  }
];

function filter(overrides = {}) {
  return filterHandoverHistory({
    handovers,
    staffLabels,
    patientLabels,
    ...overrides
  });
}

test("history selector searches patient, ward, staff and record identifiers", () => {
  assert.deepEqual(filter({ search: "patient alpha" }).map(row => row.id), ["h-1"]);
  assert.deepEqual(filter({ search: "general ward" }).map(row => row.id), ["h-2"]);
  assert.deepEqual(filter({ search: "NUR-002" }).map(row => row.id), ["h-1"]);
  assert.deepEqual(filter({ search: "h-2" }).map(row => row.id), ["h-2"]);
});

test("history selector applies staff, date range and status filters together", () => {
  const result = filter({
    selectedStaffId: "in-1",
    from: "2026-12-21",
    to: "2026-12-21",
    status: "Submitted"
  });
  assert.deepEqual(result.map(row => row.id), ["h-1"]);
  assert.deepEqual(filter({ from: "2026-12-22" }).map(row => row.id), ["h-2"]);
  assert.deepEqual(filter({ status: "Draft" }).map(row => row.id), ["h-2"]);
});

test("history event selector only returns events for visible handovers", () => {
  const events = [
    { id: "e-1", handover_id: "h-1" },
    { id: "e-2", handover_id: "h-2" },
    { id: "e-3", handover_id: "h-3" }
  ];
  assert.deepEqual(
    selectVisibleHandoverEvents(events, [handovers[0]]).map(event => event.id),
    ["e-1"]
  );
});

test("answered clarification selector returns only non-empty reply references", () => {
  const events = [
    { event_type: "clarification_response", event_data: { reply_to: "request-1" } },
    { event_type: "clarification_response", event_data: { reply_to: "" } },
    { event_type: "clarification_requested", event_data: { reply_to: "ignored" } }
  ];
  assert.deepEqual([...getAnsweredClarificationIds(events)], ["request-1"]);
});


test("clarification state pairs replies to requests and leaves unanswered requests pending", () => {
  const requests = [
    { id: "q1", event_type: "clarification_requested", target_id: "p1" },
    { id: "q2", event_type: "clarification_requested", target_id: "p2" }
  ];
  const reply = {
    id: "r1",
    event_type: "clarification_response",
    event_data: { reply_to: "q1" }
  };
  const state = getClarificationState([...requests, reply]);
  assert.deepEqual(state.requests, requests);
  assert.deepEqual(state.replies, [reply]);
  assert.equal(state.respondedIds.has("q1"), true);
  assert.deepEqual(state.pendingRequests, [requests[1]]);
});

test("clarification state ignores unrelated event types and malformed reply targets", () => {
  const state = getClarificationState([
    { id: "q1", event_type: "clarification_requested" },
    { id: "r1", event_type: "clarification_response", event_data: {} },
    { id: "a1", event_type: "patient_acknowledged" }
  ]);
  assert.equal(state.requests.length, 1);
  assert.equal(state.replies.length, 1);
  assert.deepEqual(state.pendingRequests.map(item => item.id), ["q1"]);
});

test("clarification state safely handles empty input", () => {
  const state = getClarificationState(null);
  assert.deepEqual(state.requests, []);
  assert.deepEqual(state.replies, []);
  assert.deepEqual(state.pendingRequests, []);
});

test("audit view model indexes parent handovers and marks only eligible clarification replies", async () => {
  const { buildHandoverAuditViewModel } = await import("../../js/features/nursing-handover/history-utils.js");
  const parent = { id: "h-1", outgoing_staff_id: "staff-1" };
  const request = { id: "q-1", handover_id: "h-1", event_type: "clarification_requested" };
  const answered = { id: "q-2", handover_id: "h-1", event_type: "clarification_requested" };
  const reply = { id: "r-1", handover_id: "h-1", event_type: "clarification_response", event_data: { reply_to: "q-2" } };
  const other = { id: "q-3", handover_id: "missing", event_type: "clarification_requested" };
  const rows = buildHandoverAuditViewModel([request, answered, reply, other], [parent], { id: "staff-1" });
  assert.equal(rows[0].parentHandover, parent);
  assert.equal(rows[0].canReply, true);
  assert.equal(rows[1].canReply, false);
  assert.equal(rows[2].canReply, false);
  assert.equal(rows[3].parentHandover, null);
  assert.equal(rows[3].canReply, false);
});

test("audit view model handles missing collections and staff context", async () => {
  const { buildHandoverAuditViewModel } = await import("../../js/features/nursing-handover/history-utils.js");
  assert.deepEqual(buildHandoverAuditViewModel(null, null, null), []);
});

test("history lookup builder creates staff labels and grouped patient labels", async () => {
  const { buildHandoverHistoryLookups } = await import("../../js/features/nursing-handover/history-utils.js");
  const result = buildHandoverHistoryLookups([
    { id: "s1", full_name: "Nurse A", permanent_employee_id: "NUR-01", employment_status: "active" },
    { id: "s2", full_name: "Nurse B", temp_employee_id: "TEMP-02" }
  ], [
    { handover_id: "h1", patient_snapshot: { patient_name: "Patient A", patient_number: "P-01", bed_number: "B1" } },
    { handover_id: "h1", patient_snapshot: { patient_name: "Patient B", patient_number: "P-02" } },
    { handover_id: "h2", patient_snapshot: {} }
  ]);
  assert.equal(result.staffLabels.get("s1"), "Nurse A · NUR-01 · active");
  assert.equal(result.staffLabels.get("s2"), "Nurse B · TEMP-02");
  assert.equal(result.patientLabels.get("h1"), "Patient A · P-01 · B1 | Patient B · P-02");
  assert.equal(result.patientLabels.has("h2"), false);
});

test("history lookup builder handles empty and missing rows", async () => {
  const { buildHandoverHistoryLookups } = await import("../../js/features/nursing-handover/history-utils.js");
  const result = buildHandoverHistoryLookups(null, null);
  assert.equal(result.staffLabels.size, 0);
  assert.equal(result.patientLabels.size, 0);
});
