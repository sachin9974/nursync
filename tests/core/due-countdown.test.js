import test from "node:test";
import assert from "node:assert/strict";
import { startDueCountdownRefresh } from "../../js/features/nursing-handover/due-countdown.js";

test("due countdown refresh pauses in hidden tabs and cleans up its timer", () => {
  const originalSetInterval = globalThis.setInterval;
  const originalClearInterval = globalThis.clearInterval;
  let nextTimer = 1;
  const cleared = [];
  globalThis.setInterval = () => nextTimer++;
  globalThis.clearInterval = id => cleared.push(id);

  const listeners = new Map();
  const root = {
    visibilityState: "visible",
    refreshes: 0,
    querySelectorAll() { this.refreshes += 1; return []; },
    addEventListener(name, callback) { listeners.set(name, callback); },
    removeEventListener(name) { listeners.delete(name); }
  };

  try {
    const cleanup = startDueCountdownRefresh(root, 1000);
    assert.equal(root.refreshes, 1);
    assert.equal(nextTimer, 2);

    root.visibilityState = "hidden";
    listeners.get("visibilitychange")();
    assert.deepEqual(cleared, [1]);

    root.visibilityState = "visible";
    listeners.get("visibilitychange")();
    assert.equal(root.refreshes, 2);
    assert.equal(nextTimer, 3);

    cleanup();
    assert.deepEqual(cleared, [1, 2]);
    assert.equal(listeners.has("visibilitychange"), false);
  } finally {
    globalThis.setInterval = originalSetInterval;
    globalThis.clearInterval = originalClearInterval;
  }
});
