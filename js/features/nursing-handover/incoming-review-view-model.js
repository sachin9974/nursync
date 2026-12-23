import { getClarificationState } from "./history-utils.js";

export function buildIncomingReviewViewModel(patientRecords, acknowledgements, events = []) {
  const rows = Array.isArray(patientRecords) ? patientRecords : [];
  const ackRows = Array.isArray(acknowledgements) ? acknowledgements : [];
  const eventRows = Array.isArray(events) ? events : [];
  const acknowledgedIds = new Set(ackRows
    .filter(item => item.scope_type === "patient")
    .map(item => item.handover_patient_id)
    .filter(Boolean));
  return {
    patients: rows.map(record => {
      const snapshot = record.patient_snapshot || {};
      const patientEvents = eventRows.filter(item => item.target_id === record.id);
      const clarificationState = getClarificationState(patientEvents);
      return {
        record,
        snapshot: {
          patient_name: snapshot.patient_name || "Patient",
          patient_number: snapshot.patient_number || "—",
          bed_number: snapshot.bed_number || "—"
        },
        acknowledged: acknowledgedIds.has(record.id),
        clarificationState,
        pendingClarifications: clarificationState.pendingRequests
      };
    }),
    wardAcknowledged: ackRows.some(item => item.scope_type === "ward")
  };
}
