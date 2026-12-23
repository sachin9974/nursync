import test from "node:test";
import assert from "node:assert/strict";
import { renderClinicalData } from "../../js/features/nursing-handover/clinical-renderer.js";

function element(tagName) {
  return {
    tagName,
    className: "",
    textContent: "",
    dataset: {},
    children: [],
    appendChild(child) { this.children.push(child); return child; }
  };
}
globalThis.document = { createElement: element };

function addText(parent, tag, className, value) {
  const child = element(tag);
  child.className = className;
  child.textContent = value;
  parent.appendChild(child);
  return child;
}

test("clinical renderer groups populated fields and omits empty or false values", () => {
  const target = element("main");
  renderClinicalData(target, {
    vitals_assessment: { blood_pressure: "120/80", pain: "", consent: false, stable: true },
    medication: { medicine: null }
  }, { addText, dueCountdownFields: new Set(), updateDueCountdown() {} });

  assert.equal(target.children.length, 1);
  const group = target.children[0];
  assert.equal(group.className, "handover-clinical-summary");
  assert.equal(group.children[0].textContent, "Vitals & Nursing Assessment");
  assert.deepEqual(group.children.slice(1).map(row => row.textContent), ["blood pressure: 120/80", "stable: Yes"]);
});

test("clinical renderer preserves risk category styling", () => {
  const target = element("main");
  renderClinicalData(target, { medication: { medication_risk_category: "High risk" } }, {
    addText, dueCountdownFields: new Set(), updateDueCountdown() {}
  });
  const row = target.children[0].children[1];
  assert.equal(row.children[0].textContent, "medication risk category: ");
  assert.equal(row.children[1].className, "risk-high");
  assert.equal(row.children[1].textContent, "High risk");
});

test("clinical renderer creates and updates due countdown markers", () => {
  const target = element("main");
  const updates = [];
  renderClinicalData(target, { pending_tasks: { due_at: "2026-12-22T10:00:00Z" } }, {
    addText, dueCountdownFields: new Set(["due_at"]), updateDueCountdown(node) { updates.push(node); }
  });
  const timer = target.children[0].children[2];
  assert.equal(timer.className, "handover-due-countdown");
  assert.equal(timer.dataset.dueCountdown, "2026-12-22T10:00:00Z");
  assert.equal(updates.length, 1);
  assert.equal(updates[0], timer);
});

test("clinical renderer safely handles absent or non-object section data", () => {
  const target = element("main");
  renderClinicalData(target, { sbar: null, medication: "invalid", transfusion: {} }, {
    addText, dueCountdownFields: new Set(), updateDueCountdown() {}
  });
  assert.equal(target.children.length, 0);
});
