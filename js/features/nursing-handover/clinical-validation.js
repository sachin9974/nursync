export function buildConditionalHandoverRequirements({ medication = {}, iv = {}, blood = {}, lines = {}, tasks = {} } = {}) {
  return [
    ["Medication Handover", "dose", !!medication.medicine_name],
    ["Medication Handover", "route", !!medication.medicine_name],
    ["Medication Handover", "frequency", !!medication.medicine_name],
    ["Medication Handover", "medication_status", !!medication.medicine_name],
    ["IV Fluids & Infusions", "fluid_status", !!iv.fluid_infusion_name],
    ["IV Fluids & Infusions", "current_rate", !!iv.fluid_infusion_name],
    ["Blood Transfusion", "blood_component", !!blood.transfusion_status && blood.transfusion_status !== "Not started"],
    ["Blood Transfusion", "start_completion_time", !!blood.transfusion_status && blood.transfusion_status !== "Not started"],
    ["Lines, Tubes & Drains", "site_location", !!lines.device_type],
    ["Lines, Tubes & Drains", "patency_condition", !!lines.device_type],
    ["Pending Nursing Tasks", "priority", !!tasks.task_action],
    ["Pending Nursing Tasks", "responsible_nurse", !!tasks.task_action],
    ["Pending Nursing Tasks", "due_time", !!tasks.task_action],
    ["Pending Nursing Tasks", "completion_status_reason_pending", !!tasks.task_action]
  ];
}
