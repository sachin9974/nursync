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
