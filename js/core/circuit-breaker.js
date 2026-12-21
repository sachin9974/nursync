function requirePositiveInteger(value, label) {
  if (!Number.isInteger(value) || value < 1) throw new TypeError(label + ' must be a positive integer.');
}
function requireClock(clock) {
  if (typeof clock !== 'function') throw new TypeError('now must be a function.');
}

/**
 * Deterministic circuit breaker. Callers own scheduling and network requests.
 * This utility does not retry, queue, or execute operations by itself.
 */
export function createCircuitBreaker({ failureThreshold = 3, resetTimeoutMs = 30000, now = Date.now } = {}) {
  requirePositiveInteger(failureThreshold, 'failureThreshold');
  requirePositiveInteger(resetTimeoutMs, 'resetTimeoutMs');
  requireClock(now);
  let failures = 0;
  let openedAt = null;
  let probeInFlight = false;

  function state() {
    if (openedAt === null) return 'closed';
    if (now() - openedAt < resetTimeoutMs) return 'open';
    return 'half-open';
  }

  function canAttempt() {
    const current = state();
    if (current === 'closed') return true;
    if (current === 'open' || probeInFlight) return false;
    probeInFlight = true;
    return true;
  }

  function recordSuccess() {
    failures = 0;
    openedAt = null;
    probeInFlight = false;
    return state();
  }

  function recordFailure() {
    probeInFlight = false;
    failures += 1;
    if (openedAt !== null || failures >= failureThreshold) openedAt = now();
    return state();
  }

  function snapshot() {
    return Object.freeze({ state: state(), failures, probeInFlight });
  }

  function reset() {
    failures = 0;
    openedAt = null;
    probeInFlight = false;
    return snapshot();
  }

  return Object.freeze({ canAttempt, recordSuccess, recordFailure, snapshot, reset });
}
