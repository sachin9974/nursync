function patientFromAdmission(admission) {
  return Array.isArray(admission?.patient) ? admission.patient[0] : admission?.patient;
}

export function buildAdmissionCardViewModel(admission = {}, progress = null, selectedAdmissionId = null) {
  const patient = patientFromAdmission(admission);
  const details = [
    patient?.patient_number ? `Patient ID: ${patient.patient_number}` : "",
    admission.bed_number ? `Bed: ${admission.bed_number}` : "",
    patient?.gender || ""
  ].filter(Boolean).join(" · ");
  const isAcknowledged = Boolean(progress?.acknowledged);
  const isSelected = selectedAdmissionId === admission.id;

  return {
    patientName: patient?.full_name || "Patient name unavailable",
    details,
    admissionStatus: admission.status || "Admitted",
    progressLabel: progress?.label || "No handover saved yet",
    progressClassName: `handover-patient-status ${isAcknowledged ? "is-acknowledged" : "is-pending"}`,
    isSelected
  };
}

export function buildSelectedPatientViewModel(admission) {
  if (!admission) {
    return {
      className: "handover-empty-inline",
      text: "Select a patient above to prepare their handover."
    };
  }
  const patient = patientFromAdmission(admission);
  const details = [
    patient?.patient_number ? `Patient ID: ${patient.patient_number}` : "",
    admission.bed_number ? `Bed: ${admission.bed_number}` : "",
    patient?.gender || ""
  ].filter(Boolean);
  return {
    className: "handover-selected-patient-details",
    text: [patient?.full_name || "Patient name unavailable", ...details].join(" · ")
  };
}
