// Small monotonic guard for async UI requests: only the newest request may update the view.
export function createLatestRequestGuard() {
  let latestRequestId = 0;
  return {
    next() {
      latestRequestId += 1;
      return latestRequestId;
    },
    isCurrent(requestId) {
      return requestId === latestRequestId;
    }
  };
}
