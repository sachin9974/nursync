import test from "node:test";
import assert from "node:assert/strict";
import { buildConditionalHandoverRequirements } from "../../js/features/nursing-handover/clinical-validation.js";

test("no optional clinical fields become required when their parent entry is empty", () => {
  const requirements = buildConditionalHandoverRequirements();
  assert.equal(requirements.length, 14);
  assert.ok(requirements.every(([, , required]) => required === false));
});

test("medication entry requires its dose, route, frequency and status", () => {
  const requirements = buildConditionalHandoverRequirements({ medication: { medicine_name: "Example" } });
  assert.deepEqual(requirements.slice(0, 4), [
    ["Medication Handover", "dose", true],
    ["Medication Handover", "route", true],
    ["Medication Handover", "frequency", true],
    ["Medication Handover", "medication_status", true]
  ]);
});

test("IV fluids, active transfusion, device and task requirements remain conditional", () => {
  const requirements = buildConditionalHandoverRequirements({
    iv: { fluid_infusion_name: "Normal Saline" },
    blood: { transfusion_status: "Running" },
    lines: { device_type: "Peripheral IV cannula" },
    tasks: { task_action: "Review site" }
  });
  assert.ok(requirements.filter(([, , required]) => required).length === 10);
  assert.equal(requirements[6][2], true);
  assert.equal(requirements[7][2], true);
});

test("a not-started transfusion does not require component or timing details", () => {
  const requirements = buildConditionalHandoverRequirements({ blood: { transfusion_status: "Not started" } });
  assert.equal(requirements[6][2], false);
  assert.equal(requirements[7][2], false);
});
