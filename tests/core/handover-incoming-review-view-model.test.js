import test from "node:test";
import assert from "node:assert/strict";
import { buildIncomingReviewViewModel } from "../../js/features/nursing-handover/incoming-review-view-model.js";

test("normalizes patient snapshot labels and acknowledgement state", () => {
  const result = buildIncomingReviewViewModel([
    { id: "p1", patient_snapshot: { patient_name: "Asha", patient_number: "N-1", bed_number: "B-4" } },
    { id: "p2", patient_snapshot: {} }
  ], [{ scope_type: "patient", handover_patient_id: "p1" }]);
  assert.deepEqual(result.patients.map(item => item.snapshot), [
    { patient_name: "Asha", patient_number: "N-1", bed_number: "B-4" },
    { patient_name: "Patient", patient_number: "—", bed_number: "—" }
  ]);
  assert.equal(result.patients[0].acknowledged, true);
  assert.equal(result.patients[1].acknowledged, false);
});

test("keeps acknowledgement locked while a clarification request is unanswered", () => {
  const result = buildIncomingReviewViewModel([{ id: "p1" }], [], [
    { id: "q1", target_id: "p1", event_type: "clarification_requested", event_data: { message: "Confirm allergy" } }
  ]);
  assert.equal(result.patients[0].pendingClarifications.length, 1);
  assert.equal(result.patients[0].clarificationState.requests[0].id, "q1");
});

test("unlocks clarification after a matching response", () => {
  const result = buildIncomingReviewViewModel([{ id: "p1" }], [], [
    { id: "q1", target_id: "p1", event_type: "clarification_requested" },
    { id: "r1", target_id: "p1", event_type: "clarification_response", event_data: { reply_to: "q1" } }
  ]);
  assert.equal(result.patients[0].pendingClarifications.length, 0);
  assert.equal(result.patients[0].clarificationState.replies.length, 1);
});

test("derives ward acknowledgement independently from patient acknowledgements", () => {
  const result = buildIncomingReviewViewModel([], [{ scope_type: "ward", handover_patient_id: null }]);
  assert.equal(result.wardAcknowledged, true);
});
