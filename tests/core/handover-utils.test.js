import test from "node:test";
import assert from "node:assert/strict";
import {
  localDateString,
  slugify,
  toLocalDateTimeValue,
  buildDueCountdownViewModel
} from "../../js/features/nursing-handover/handover-utils.js";

test("localDateString formats the local calendar date with zero padding", () => {
  assert.equal(localDateString(new Date(2026, 0, 5, 12, 0, 0)), "2026-01-05");
  assert.equal(localDateString(new Date(2026, 10, 21, 12, 0, 0)), "2026-11-21");
});

test("slugify preserves the existing lowercase underscore normalization", () => {
  assert.equal(slugify("Vitals & Nursing Assessment"), "vitals_nursing_assessment");
  assert.equal(slugify("  Ward---Handover  "), "ward_handover");
});

test("toLocalDateTimeValue formats a local datetime for datetime-local controls", () => {
  const date = new Date(2026, 11, 21, 9, 7, 0);
  const expected = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}T${String(date.getHours()).padStart(2,"0")}:${String(date.getMinutes()).padStart(2,"0")}`;
  assert.equal(toLocalDateTimeValue(date), expected);
});

test("due countdown view model handles invalid, upcoming, soon, and overdue times", () => {
  const now = new Date("2026-12-22T00:00:00Z").getTime();
  assert.deepEqual(buildDueCountdownViewModel("", now), {
    className: "",
    text: "Set due date and time to start timer."
  });
  assert.deepEqual(buildDueCountdownViewModel("invalid", now), {
    className: "",
    text: "Set due date and time to start timer."
  });
  assert.deepEqual(buildDueCountdownViewModel(new Date(now + 4 * 24 * 60 * 60 * 1000).toISOString(), now), {
    className: "",
    text: "Time remaining · 4d 0h 0m"
  });
  assert.deepEqual(buildDueCountdownViewModel(new Date(now + 2 * 60 * 60 * 1000 + 5 * 60 * 1000).toISOString(), now), {
    className: "is-due-soon",
    text: "Time remaining · 2h 5m"
  });
  assert.deepEqual(buildDueCountdownViewModel(new Date(now - 3661 * 1000).toISOString(), now), {
    className: "is-overdue",
    text: "OVERDUE · 01h 01m 01s"
  });
});
