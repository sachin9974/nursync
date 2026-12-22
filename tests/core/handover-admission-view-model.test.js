import test from "node:test";
import assert from "node:assert/strict";
import { buildAdmissionCardViewModel } from "../../js/features/nursing-handover/admission-view-model.js";

test("builds admission card details from an array-shaped patient relation", () => {
  const view = buildAdmissionCardViewModel({
    id: "admission-1",
    patient: [{ full_name: "Asha Patel", patient_number: "P-101", gender: "Female" }],
    bed_number: "ICU-4",
    status: "active"
  });
  assert.deepEqual(view, {
    patientName: "Asha Patel",
    details: "Patient ID: P-101 · Bed: ICU-4 · Female",
    admissionStatus: "active",
    progressLabel: "No handover saved yet",
    progressClassName: "handover-patient-status is-pending",
    isSelected: false
  });
});

test("supports object-shaped patient relations and missing display values", () => {
  const view = buildAdmissionCardViewModel({ id: "admission-2", patient: { full_name: "Ravi Shah" } });
  assert.equal(view.patientName, "Ravi Shah");
  assert.equal(view.details, "");
  assert.equal(view.admissionStatus, "Admitted");
});

test("preserves acknowledged and pending progress labels", () => {
  const acknowledged = buildAdmissionCardViewModel({ id: "a" }, { acknowledged: true, label: "Acknowledged" });
  const pending = buildAdmissionCardViewModel({ id: "b" }, { acknowledged: false, label: "Clarification pending" });
  assert.equal(acknowledged.progressClassName, "handover-patient-status is-acknowledged");
  assert.equal(acknowledged.progressLabel, "Acknowledged");
  assert.equal(pending.progressClassName, "handover-patient-status is-pending");
  assert.equal(pending.progressLabel, "Clarification pending");
});

test("marks only the matching admission as selected", () => {
  assert.equal(buildAdmissionCardViewModel({ id: "same" }, null, "same").isSelected, true);
  assert.equal(buildAdmissionCardViewModel({ id: "other" }, null, "same").isSelected, false);
});

test("builds selected patient empty state and patient summary", async () => {
  const { buildSelectedPatientViewModel } = await import("../../js/features/nursing-handover/admission-view-model.js");
  assert.deepEqual(buildSelectedPatientViewModel(null), {
    className: "handover-empty-inline",
    text: "Select a patient above to prepare their handover."
  });
  assert.deepEqual(buildSelectedPatientViewModel({
    patient: { full_name: "Meera Shah", patient_number: "P-202", gender: "Female" },
    bed_number: "W-12"
  }), {
    className: "handover-selected-patient-details",
    text: "Meera Shah · Patient ID: P-202 · Bed: W-12 · Female"
  });
});
