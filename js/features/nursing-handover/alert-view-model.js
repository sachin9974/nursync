export function buildAlertCardViewModel(alertRecord = {}, currentProfileId = null) {
  const severity = String(alertRecord.severity || "");
  const status = String(alertRecord.status || "");
  const dueLabel = alertRecord.due_at
    ? `Due: ${new Date(alertRecord.due_at).toLocaleString()}`
    : "";
  return {
    className: `handover-alert-record ${severity === "high" ? "is-high" : severity === "medium" ? "is-medium" : ""}` ,
    heading: `${severity.toUpperCase()} · ${status.toUpperCase()} · ${alertRecord.title}` ,
    description: alertRecord.description || `Alert ID: ${alertRecord.id}` ,
    dueLabel,
    canEscalate: alertRecord.created_by === currentProfileId && status === "open"
  };
}

export function buildLeaderAlertSummary(alerts, now = Date.now()) {
  const rows = Array.isArray(alerts) ? alerts : [];
  return rows.reduce((summary, item) => {
    if (item.severity === "critical") summary.critical += 1;
    if (item.status === "open") summary.open += 1;
    if (item.status === "escalated") summary.escalated += 1;
    if (item.due_at && new Date(item.due_at).getTime() < now) summary.overdue += 1;
    return summary;
  }, { critical: 0, open: 0, escalated: 0, overdue: 0 });
}
