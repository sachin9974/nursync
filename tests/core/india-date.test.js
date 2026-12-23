import test from "node:test";
import assert from "node:assert/strict";
import { getIndiaDateKey } from "../../js/core/india-date.js";

test("NurSync operational date follows Asia/Kolkata across UTC midnight", () => {
  assert.equal(getIndiaDateKey(new Date("2026-12-22T19:00:00.000Z")), "2026-12-23");
  assert.equal(getIndiaDateKey(new Date("2026-12-23T18:29:59.000Z")), "2026-12-23");
  assert.equal(getIndiaDateKey(new Date("2026-12-23T18:30:00.000Z")), "2026-12-24");
});
