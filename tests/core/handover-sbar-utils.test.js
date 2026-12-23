import test from "node:test";
import assert from "node:assert/strict";
import { buildSbarDraft, buildSbarAutofillViewModel } from "../../js/features/nursing-handover/sbar-utils.js";

test("builds SBAR situation from admission and patient snapshot", () => {
  const result = buildSbarDraft({
    admission: {
      patient: [{ full_name: "Asha Patel", patient_number: "P-101" }],
      bed_number: "ICU-4",
      status: "active"
    },
    vitals: { primary_diagnosis_admission_reason: "Post-operative monitoring" }
  });
  assert.equal(result.situation, [
    "Patient: Asha Patel",
    "Patient ID: P-101",
    "Bed: ICU-4",
    "Admission status: active",
    "Current reason / diagnosis: Post-operative monitoring"
  ].join("\n"));
});

test("supports object-shaped patient relation and trims values", () => {
  const result = buildSbarDraft({
    admission: { patient: { full_name: "  Ravi Shah " } },
    vitals: { relevant_comorbidities: "  Diabetes " }
  });
  assert.equal(result.situation, "Patient: Ravi Shah");
  assert.equal(result.background, "Relevant comorbidities: Diabetes");
});

test("uses wound dressing assessment when skin integrity is absent", () => {
  const result = buildSbarDraft({
    vitals: { wound_dressing_assessment: "Dressing intact" }
  });
  assert.equal(result.assessment, "Skin / wound assessment: Dressing intact");
});

test("keeps empty sections empty and combines pending tasks with safety follow-up", () => {
  const result = buildSbarDraft({
    pending: { task_action: "Repeat observations", priority: "High" },
    safety: { pending_investigations: "CBC", due_time_follow_up: "14:00" },
    vitals: { clinical_team_update: "Review after results" }
  });
  assert.equal(result.background, "");
  assert.equal(result.recommendation, [
    "Pending nursing task: Repeat observations",
    "Task priority: High",
    "Pending investigation: CBC",
    "Follow-up due time: 14:00",
    "Doctor / clinical team plan: Review after results"
  ].join("\n"));
});

test("handles missing admission and input sections without throwing", () => {
  assert.deepEqual(buildSbarDraft({}), {
    situation: "",
    background: "",
    assessment: "",
    recommendation: ""
  });
});

test("SBAR autofill fills only empty fields and reports preserved entries", () => {
  const result = buildSbarAutofillViewModel(
    { situation: "Patient: Asha", background: "Comorbidities: Diabetes", assessment: "", recommendation: "Repeat observations" },
    { situation: "Existing SBAR", background: "   ", assessment: "", recommendation: "Existing plan" }
  );
  assert.deepEqual(result.values, { background: "Comorbidities: Diabetes" });
  assert.equal(result.filled, 1);
  assert.equal(result.preserved, 2);
  assert.equal(result.status, "Auto-Fill complete: 1 section(s) filled from information already entered above. Review and edit before saving. 2 existing section(s) were preserved.");
});

test("SBAR autofill reports preserved or unavailable data when nothing can be filled", () => {
  assert.equal(buildSbarAutofillViewModel({ situation: "Generated" }, { situation: "Existing" }).status,
    "Existing SBAR text was preserved. No empty section had enough entered information to fill.");
  assert.equal(buildSbarAutofillViewModel({ situation: "" }).status,
    "No available information to fill SBAR. Enter verified patient details and nursing assessment first.");
});

test("SBAR autofill ignores fields that are not present in the form", () => {
  const result = buildSbarAutofillViewModel(
    { situation: "Patient: Asha", background: "Comorbidities: Diabetes" },
    { situation: "" }
  );
  assert.deepEqual(result.values, { situation: "Patient: Asha" });
  assert.equal(result.filled, 1);
  assert.equal(result.preserved, 0);
});
