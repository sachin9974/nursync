function lines(entries) {
  return entries
    .filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== "")
    .map(([label, value]) => `${label}: ${String(value).trim()}`);
}

export function buildSbarDraft({ admission, vitals = {}, pending = {}, safety = {} }) {
  const patient = Array.isArray(admission?.patient) ? admission.patient[0] : admission?.patient;
  const situation = lines([
    ["Patient", patient?.full_name],
    ["Patient ID", patient?.patient_number],
    ["Bed", admission?.bed_number],
    ["Admission status", admission?.status],
    ["Current reason / diagnosis", vitals.primary_diagnosis_admission_reason]
  ]).join("\n");

  const background = lines([
    ["Relevant comorbidities", vitals.relevant_comorbidities],
    ["Responsible consultant / doctor", vitals.responsible_consultant],
    ["Isolation / infection precautions", vitals.patient_isolation_precautions],
    ["Documented care plan / limitations", vitals.documented_care_plan_limitations]
  ]).join("\n");

  const assessment = lines([
    ["Observation date & time", vitals.vitals_recorded_at],
    ["Blood pressure", vitals.vital_blood_pressure],
    ["Pulse rate", vitals.vital_pulse_rate],
    ["Respiratory rate", vitals.vital_respiratory_rate],
    ["Temperature", vitals.vital_temperature],
    ["SpO₂", vitals.vital_spo2],
    ["Pain score", vitals.vital_pain_score],
    ["Blood glucose", vitals.vital_blood_glucose],
    ["Consciousness / AVPU", vitals.neuro_consciousness_avpu],
    ["GCS", vitals.neuro_gcs],
    ["Airway / breathing", vitals.resp_airway_breathing],
    ["Oxygen support", vitals.resp_oxygen_support],
    ["Circulation", vitals.cardio_assessment],
    ["Neurological / limb movement", vitals.neuro_limb_movement],
    ["Skin / wound assessment", vitals.skin_integrity_pressure_areas || vitals.wound_dressing_assessment],
    ["Other nursing concern", vitals.other_nursing_concern],
    ["Emergency event / response", safety.emergency_event_intervention_and_patient_response]
  ]).join("\n");

  const recommendation = lines([
    ["Pending nursing task", pending.task_action],
    ["Task priority", pending.priority],
    ["Task due time", pending.due_time],
    ["Completion status / reason pending", pending.completion_status_reason_pending],
    ["Pending investigation", safety.pending_investigations],
    ["Follow-up due time", safety.due_time_follow_up],
    ["Special nursing instructions", safety.special_nursing_instructions],
    ["Doctor / clinical team plan", vitals.clinical_team_update]
  ]).join("\n");

  return { situation, background, assessment, recommendation };
}

export function buildSbarAutofillViewModel(draft, existingValues = {}) {
  const values = {};
  let filled = 0;
  let preserved = 0;
  Object.entries(draft || {}).forEach(([key, value]) => {
    if (!(key in existingValues) || !value) return;
    if (String(existingValues[key] || "").trim()) {
      preserved += 1;
      return;
    }
    values[key] = value;
    filled += 1;
  });
  const status = filled
    ? `Auto-Fill complete: ${filled} section(s) filled from information already entered above. Review and edit before saving.${preserved ? ` ${preserved} existing section(s) were preserved.` : ""}`
    : preserved
      ? "Existing SBAR text was preserved. No empty section had enough entered information to fill."
      : "No available information to fill SBAR. Enter verified patient details and nursing assessment first.";
  return { values, filled, preserved, status };
}
