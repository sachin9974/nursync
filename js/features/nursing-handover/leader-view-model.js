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
