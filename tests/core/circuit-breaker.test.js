import test from "node:test";
import assert from "node:assert/strict";
import { createCircuitBreaker } from "../../js/core/circuit-breaker.js";

test("stays closed below the failure threshold", () => {
  const breaker = createCircuitBreaker({ failureThreshold: 2, now: () => 100 });
  assert.equal(breaker.canAttempt(), true);
  assert.equal(breaker.recordFailure(), 'closed');
  assert.equal(breaker.canAttempt(), true);
});

test("opens at the threshold and blocks attempts during cooldown", () => {
  let time = 100;
  const breaker = createCircuitBreaker({ failureThreshold: 2, resetTimeoutMs: 50, now: () => time });
  breaker.recordFailure();
  assert.equal(breaker.recordFailure(), 'open');
  assert.equal(breaker.canAttempt(), false);
  time = 149;
  assert.equal(breaker.snapshot().state, 'open');
  assert.equal(breaker.canAttempt(), false);
});

test("allows only one half-open probe and closes after success", () => {
  let time = 0;
  const breaker = createCircuitBreaker({ failureThreshold: 1, resetTimeoutMs: 10, now: () => time });
  breaker.recordFailure();
  time = 10;
  assert.equal(breaker.snapshot().state, 'half-open');
  assert.equal(breaker.canAttempt(), true);
  assert.equal(breaker.canAttempt(), false);
  assert.equal(breaker.recordSuccess(), 'closed');
  assert.equal(breaker.canAttempt(), true);
});

test("reopens after a failed half-open probe", () => {
  let time = 0;
  const breaker = createCircuitBreaker({ failureThreshold: 1, resetTimeoutMs: 10, now: () => time });
  breaker.recordFailure();
  time = 10;
  assert.equal(breaker.canAttempt(), true);
  assert.equal(breaker.recordFailure(), 'open');
  assert.equal(breaker.canAttempt(), false);
});

test("validates options and supports an explicit reset", () => {
  assert.throws(() => createCircuitBreaker({ failureThreshold: 0 }), TypeError);
  assert.throws(() => createCircuitBreaker({ now: 5 }), TypeError);
  const breaker = createCircuitBreaker();
  breaker.recordFailure();
  assert.equal(breaker.reset().state, 'closed');
  assert.equal(breaker.snapshot().failures, 0);
});
