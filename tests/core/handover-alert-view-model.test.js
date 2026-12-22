import test from "node:test";
import assert from "node:assert/strict";
import { buildAlertCardViewModel } from "../../js/features/nursing-handover/alert-view-model.js";

test("builds alert heading, description and severity class", () => {
  const view = buildAlertCardViewModel({
    id: "alert-1", title: "Fall risk", severity: "high", status: "open",
    description: "Patient requires close observation."
  }, "profile-1");
  assert.equal(view.className, "handover-alert-record is-high");
  assert.equal(view.heading, "HIGH · OPEN · Fall risk");
  assert.equal(view.description, "Patient requires close observation.");
  assert.equal(view.dueLabel, "");
});

test("uses alert ID fallback when description is absent", () => {
  const view = buildAlertCardViewModel({ id: "alert-2", title: "Review", severity: "low", status: "open" });
  assert.equal(view.description, "Alert ID: alert-2");
  assert.equal(view.className, "handover-alert-record ");
});

test("only creator can escalate an open alert", () => {
  const alert = { id: "a", title: "T", severity: "medium", status: "open", created_by: "p1" };
  assert.equal(buildAlertCardViewModel(alert, "p1").canEscalate, true);
  assert.equal(buildAlertCardViewModel(alert, "p2").canEscalate, false);
  assert.equal(buildAlertCardViewModel({ ...alert, status: "resolved" }, "p1").canEscalate, false);
});

test("formats due time when present", () => {
  const view = buildAlertCardViewModel({
    id: "a", title: "T", severity: "medium", status: "open", due_at: "2026-12-22T00:00:00.000Z"
  });
  assert.match(view.dueLabel, /^Due: /);
});
