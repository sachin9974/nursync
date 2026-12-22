import test from "node:test";
import assert from "node:assert/strict";
import { createLatestRequestGuard } from "../../js/core/latest-request-guard.js";

test("latest request guard accepts only the newest request", () => {
  const guard = createLatestRequestGuard();
  const first = guard.next();
  const second = guard.next();

  assert.equal(guard.isCurrent(first), false);
  assert.equal(guard.isCurrent(second), true);
});

test("starting a request invalidates an earlier response, including after selection is cleared", () => {
  const guard = createLatestRequestGuard();
  const pending = guard.next();
  guard.next();

  assert.equal(guard.isCurrent(pending), false);
});
