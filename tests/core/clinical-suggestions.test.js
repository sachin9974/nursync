import test from "node:test";
import assert from "node:assert/strict";
import { clinicalSuggestions } from "../../js/features/nursing-handover/clinical-suggestions.js";

test("clinical suggestion catalog retains all expected handover field groups", () => {
  const expected = [
    "route", "frequency", "medication_status", "risk_category",
    "fluid_infusion_name", "fluid_status", "transfusion_status",
    "blood_component", "device_type", "patency_condition", "fall_risk",
    "pressure_injury_risk", "pending_investigations", "priority",
    "completion_status_reason_pending", "neuro_consciousness_avpu",
    "resp_oxygen_support", "nutrition_diet_route", "mobility_assistance",
    "patient_isolation_precautions"
  ];
  assert.deepEqual(Object.keys(clinicalSuggestions), expected);
});

test("clinical suggestion options preserve key risk and medication choices", () => {
  assert.deepEqual(clinicalSuggestions.risk_category, ["Low", "Medium", "High", "Critical"]);
  assert.ok(clinicalSuggestions.route.includes("IV"));
  assert.ok(clinicalSuggestions.frequency.includes("STAT"));
  assert.ok(clinicalSuggestions.medication_status.includes("Held"));
});

test("every clinical suggestion group contains non-empty string options", () => {
  for (const [field, options] of Object.entries(clinicalSuggestions)) {
    assert.ok(Array.isArray(options), field + " must be an array");
    assert.ok(options.length > 0, field + " must not be empty");
    assert.ok(options.every(value => typeof value === "string" && value.length > 0), field + " options must be non-empty strings");
  }
});
