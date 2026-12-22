import { getClarificationState } from "./history-utils.js";

const ACTIVE_HANDOVER_STATUSES = new Set(["submitted", "partially_acknowledged"]);

export function buildLeaderHandoverViewModel(records, patientRows, wardRows, acknowledgements, today) {
  const handovers = Array.isArray(records) ? records : [];
  const patients = Array.isArray(patientRows) ? patientRows : [];
  const wards = Array.isArray(wardRows) ? wardRows : [];
  const ackRows = Array.isArray(acknowledgements) ? acknowledgements : [];
  const handoverById = new Map(handovers.map(item => [item.id, item]));
  const acknowledgedPatientIds = new Set(ackRows
    .filter(item => item.acknowledged_at && item.handover_patient_id)
    .map(item => item.handover_patient_id));
  const acknowledgedWardIds = new Set(ackRows
    .filter(item => item.acknowledged_at && item.scope_type === "ward")
    .map(item => item.handover_id));
  const todayRecords = handovers.filter(item => item.handover_date === today);
  const pendingPatientRows = patients
    .filter(row => ACTIVE_HANDOVER_STATUSES.has(handoverById.get(row.handover_id)?.status)
      && !acknowledgedPatientIds.has(row.id))
    .map(row => ({ ...row, parent: handoverById.get(row.handover_id) }));
  const pendingWardRows = wards
    .filter(row => ACTIVE_HANDOVER_STATUSES.has(handoverById.get(row.handover_id)?.status)
      && !acknowledgedWardIds.has(row.handover_id))
    .map(row => ({ ...row, parent: handoverById.get(row.handover_id) }));
  const patientPending = patients.filter(row => {
    const parent = handoverById.get(row.handover_id);
    return parent?.handover_date === today
      && ACTIVE_HANDOVER_STATUSES.has(parent.status)
      && !acknowledgedPatientIds.has(row.id);
  }).length;
  const wardPending = wards.filter(row => {
    const parent = handoverById.get(row.handover_id);
    return parent?.handover_date === today
      && ACTIVE_HANDOVER_STATUSES.has(parent.status)
      && !acknowledgedWardIds.has(row.handover_id);
  }).length;
  return {
    todayRecords,
    pendingHandovers: todayRecords.filter(item => ACTIVE_HANDOVER_STATUSES.has(item.status)).length,
    completedHandovers: todayRecords.filter(item => item.status === "completed").length,
    patientPending,
    wardPending,
    pendingPatientRows,
    pendingWardRows
  };
}


export function buildLeaderMonitoringRows(records, patientRows, wardRows, acknowledgements) {
  const handovers = Array.isArray(records) ? records : [];
  const patients = Array.isArray(patientRows) ? patientRows : [];
  const wards = Array.isArray(wardRows) ? wardRows : [];
  const ackRows = Array.isArray(acknowledgements) ? acknowledgements : [];
  const handoverById = new Map(handovers.map(item => [item.id, item]));
  const patientsByHandover = new Map();
  const wardByHandover = new Map();
  const acknowledgedPatientIds = new Set(ackRows
    .filter(item => item.acknowledged_at && item.handover_patient_id)
    .map(item => item.handover_patient_id));
  const acknowledgedWardIds = new Set(ackRows
    .filter(item => item.acknowledged_at && item.scope_type === "ward")
    .map(item => item.handover_id));

  patients.forEach(patient => {
    const rows = patientsByHandover.get(patient.handover_id) || [];
    rows.push({ ...patient, acknowledged: acknowledgedPatientIds.has(patient.id) });
    patientsByHandover.set(patient.handover_id, rows);
  });
  wards.forEach(row => wardByHandover.set(row.handover_id, {
    ...row,
    acknowledged: acknowledgedWardIds.has(row.handover_id)
  }));

  const handoverRows = handovers.map(record => ({
    record,
    patients: patientsByHandover.get(record.id) || [],
    ward: wardByHandover.get(record.id) || null
  }));
  const wardProgressRows = wards.map(row => ({
    row,
    parent: handoverById.get(row.handover_id) || null,
    acknowledged: acknowledgedWardIds.has(row.handover_id)
  }));
  return { handoverRows, wardProgressRows };
}

export function buildNurseDashboardSummary(handovers, alerts, now = Date.now()) {
  const handoverRows = Array.isArray(handovers) ? handovers : [];
  const alertRows = Array.isArray(alerts) ? alerts : [];
  return {
    pendingHandovers: handoverRows.filter(item =>
      item.status === "submitted" || item.status === "partially_acknowledged"
    ).length,
    criticalAlerts: alertRows.filter(item =>
      item.severity === "critical" && item.status !== "resolved"
    ).length,
    openAlerts: alertRows.filter(item => item.status === "open").length,
    escalatedAlerts: alertRows.filter(item => item.status === "escalated").length,
    overdueAlerts: alertRows.filter(item =>
      item.status !== "resolved"
      && item.due_at
      && new Date(item.due_at).getTime() < now
    ).length
  };
}

export function buildTodayHandoverProgress(handovers, patientRows, wardRows, acknowledgements, events) {
  const handoverRows = Array.isArray(handovers) ? handovers : [];
  const patients = Array.isArray(patientRows) ? patientRows : [];
  const wards = Array.isArray(wardRows) ? wardRows : [];
  const acks = Array.isArray(acknowledgements) ? acknowledgements : [];
  const eventRows = Array.isArray(events) ? events : [];
  const handoverById = new Map(handoverRows.map(item => [item.id, item]));
  const patientAckIds = new Set(acks.filter(item => item.scope_type === "patient").map(item => item.handover_patient_id));
  const wardAckIds = new Set(acks.filter(item => item.scope_type === "ward").map(item => item.handover_id));
  const clarificationState = getClarificationState(eventRows);
  const pendingTargets = new Set(clarificationState.pendingRequests.map(item => item.target_id));
  const orderedPatients = [...patients].sort((a, b) =>
    new Date(handoverById.get(b.handover_id)?.created_at || 0)
      - new Date(handoverById.get(a.handover_id)?.created_at || 0)
  );
  const seenAdmissions = new Set();
  const patientProgress = [];
  orderedPatients.forEach(item => {
    const admissionId = String(item.admission_id);
    if (seenAdmissions.has(admissionId)) return;
    seenAdmissions.add(admissionId);
    const parent = handoverById.get(item.handover_id);
    const acknowledged = patientAckIds.has(item.id);
    patientProgress.push({
      admissionId,
      acknowledged,
      label: pendingTargets.has(item.id) ? "Clarification pending"
        : acknowledged ? "Acknowledged"
        : parent?.status === "draft" ? "Draft saved"
        : "Awaiting acknowledgement"
    });
  });
  const latestWard = [...wards].sort((a, b) =>
    new Date(handoverById.get(b.handover_id)?.created_at || 0)
      - new Date(handoverById.get(a.handover_id)?.created_at || 0)
  )[0] || null;
  let wardProgress = null;
  if (latestWard) {
    const parent = handoverById.get(latestWard.handover_id);
    wardProgress = wardAckIds.has(latestWard.handover_id)
      ? "Common ward handover acknowledged."
      : parent?.status === "draft"
        ? "Common ward handover saved as draft; awaiting submission."
        : "Common ward handover is awaiting acknowledgement.";
  }
  return { patientProgress, wardProgress, latestWard };
}
