import { supabase } from "./supabase.js";
import { getSession, getProfile, logout } from "./auth.js";

const tabs = Array.from(document.querySelectorAll(".handover-tab[data-view]"));
const panels = Array.from(document.querySelectorAll(".handover-view[data-panel]"));
const today = localDateString();
let staffContext = null;
let dutyContext = null;
let profileContext = null;
let selectedAdmission = null;
let currentHandover = null;
let selectedIncomingHandover = null;
let incomingPatients = [];
let historyHandovers = [];
let historyEvents = [];
let historyPatientLabels = new Map();
let historyStaffLabels = new Map();
let historyStaffRows = [];
const admissionsById = new Map();
const patientProgressByAdmission = new Map();
let wardHandoverProgress = null;
let medicineCatalog = [];

const clinicalSuggestions = {
  route: ["Oral","IV","IM","SC","ID","Topical","Inhalation","Sublingual","Buccal","Rectal","Vaginal","Ophthalmic","Otic","Nasal","Enteral / NG tube","Intrathecal","Intra-articular"],
  frequency: ["Once","STAT","OD","BD","TDS","QID","Every 4 hours","Every 6 hours","Every 8 hours","Every 12 hours","At bedtime (HS)","Before meals (AC)","After meals (PC)","PRN","SOS","As prescribed"],
  medication_status: ["Current","Held","Discontinued","Pending","Completed"],
  risk_category: ["Low","Medium","High","Critical"],
  fluid_infusion_name: ["0.9% Sodium Chloride (Normal Saline)","Ringer's Lactate","5% Dextrose (D5W)","10% Dextrose (D10W)","DNS (Dextrose Normal Saline)","Half Normal Saline (0.45% NaCl)","Plasma-Lyte","As prescribed"],
  fluid_status: ["Not started","Running","Paused","Completed","Stopped","On hold"],
  transfusion_status: ["Not started","Running","Completed","Stopped","Reaction suspected","Reaction reported"],
  blood_component: ["Packed Red Blood Cells (PRBC)","Whole Blood","Platelets","Fresh Frozen Plasma (FFP)","Cryoprecipitate","Other component — enter details"],
  device_type: ["Peripheral IV cannula","Central venous catheter (CVC)","PICC line","Arterial line","Urinary catheter (Foley)","Ryle's / NG tube","PEG tube","Tracheostomy tube","Chest drain","Surgical drain","Other device — enter details"],
  patency_condition: ["Patent","Not patent / blocked","Leaking","Redness / inflammation","Clean, dry and intact","Dislodged","Needs review"],
  fall_risk: ["Low","Moderate","High","Not assessed"],
  pressure_injury_risk: ["Low","Moderate","High","Not assessed"],
  pending_investigations: ["CBC","RFT","LFT","Serum electrolytes","Blood glucose","Blood culture","Urine culture","ECG","Chest X-ray","Ultrasound","CT scan","MRI","Other — enter test name"],
  priority: ["Critical","High","Medium","Low"],
  completion_status_reason_pending: ["Pending","In progress","Completed","Partially completed","Deferred","Not done — document reason"],
  neuro_consciousness_avpu: ["Alert","Responds to Voice","Responds to Pain","Unresponsive","Not assessed — document reason"],
  resp_oxygen_support: ["Room air","Nasal cannula","Simple face mask","Venturi mask","Non-rebreather mask","High-flow nasal cannula (HFNC)","Non-invasive ventilation (CPAP/BiPAP)","Invasive ventilator","Tracheostomy oxygen","Other — document device"],
  nutrition_diet_route: ["Oral — regular diet","Oral — modified texture","NPO","Nasogastric (NG) tube","PEG / gastrostomy","Jejunostomy tube","Parenteral nutrition","Other — document route"],
  mobility_assistance: ["Independent","Supervision required","One-person assistance","Two-person assistance","Transfer aid required","Bed-bound","On bed rest as prescribed","Other — document"],
  patient_isolation_precautions: ["Standard precautions","Contact precautions","Droplet precautions","Airborne precautions","Protective isolation","Combined precautions — specify","No additional isolation documented","Other — verify current order"],
};

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function showHandoverView(viewName) {
  const target = panels.find(panel => panel.dataset.panel === viewName);
  if (!target) return;
  panels.forEach(panel => {
    const active = panel === target;
    panel.hidden = !active;
    panel.classList.toggle("is-visible", active);
  });
  tabs.forEach(tab => {
    const active = tab.dataset.view === viewName;
    tab.classList.toggle("is-active", active);
    if (active) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  });
  if (viewName === "receive") loadIncomingHandovers().catch(showWorkflowError);
  if (viewName === "history") loadHandoverHistory().catch(showWorkflowError);
  if (viewName === "overview") loadDashboardSummary().catch(showWorkflowError);
}

function setText(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function showWorkflowError(error) {
  console.error("Nursing Handover workflow error:", error);
  setText("handover-data-status", "A handover action could not be completed. Please refresh and try again.");
}

function reportAuditFailure(error) {
  console.error("Nursing Handover audit event could not be saved:", error);
  setText("handover-data-status", "The clinical action was saved, but its audit event could not be recorded. Please notify your Nursing Supervisor.");
}

function setNotice(element, message, isError = false) {
  if (!element) return;
  element.textContent = message;
  element.classList.toggle("is-error", isError);
}

function emptyMessage(container, message) {
  if (!container) return;
  const p = document.createElement("p");
  p.className = "handover-empty-inline";
  p.textContent = message;
  container.replaceChildren(p);
}

function appendEvent(handoverId, eventType, scopeType = "handover", targetId = null, eventData = {}) {
  return supabase.from("nursing_handover_events").insert({
    handover_id: handoverId,
    hospital_id: profileContext.hospital_id,
    actor_id: profileContext.id,
    event_type: eventType,
    scope_type: scopeType,
    target_id: targetId,
    event_data: eventData
  });
}

function slugify(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function getSection(title) {
  return Array.from(document.querySelectorAll("#handover-view-prepare .handover-panel"))
    .find(section => section.querySelector("h3")?.textContent.trim() === title);
}

async function loadMedicineCatalog() {
  const input = document.getElementById("handover-medicine-name");
  const status = document.getElementById("handover-medicine-catalog-status");
  if (!input || !status) return;

  try {
    const response = await fetch(new URL("../data/pmbjp-medicines.json", import.meta.url));
    if (!response.ok) throw new Error(`Catalogue request failed (${response.status}).`);
    const catalogue = await response.json();
    medicineCatalog = Array.isArray(catalogue.medicines) ? catalogue.medicines : [];
    status.textContent = `${medicineCatalog.length.toLocaleString()} PM Jan Aushadhi catalogue entries loaded. Search by generic medicine name or PMBI drug code. Custom medicine entry is also allowed when no match is found. Catalogue list date: 22 Sep 2025; checked on 19 Dec 2026. Confirm hospital formulary and stock before use.`;
    input.addEventListener("input", () => {
      if (input.dataset.selectedDrugCode && input.value !== input.dataset.selectedGenericName) {
        delete input.dataset.selectedDrugCode;
        delete input.dataset.selectedGenericName;
      }
      renderMedicineSearchResults();
      updateMedicineCatalogInfo();
    });
    input.addEventListener("focus", renderMedicineSearchResults);
    input.addEventListener("change", updateMedicineCatalogInfo);
    document.addEventListener("click", event => {
      const results = document.getElementById("pmbjp-medicine-results");
      if (results && !results.contains(event.target) && event.target !== input) results.hidden = true;
    });
    updateMedicineCatalogInfo();
  } catch (error) {
    console.error("PM Jan Aushadhi medicine catalogue could not load:", error);
    status.textContent = "PM Jan Aushadhi list could not load. You can still type a custom medicine name; verify it against the prescription/MAR.";
    status.classList.add("is-error");
  }
}

function renderMedicineSearchResults() {
  const input = document.getElementById("handover-medicine-name");
  const results = document.getElementById("pmbjp-medicine-results");
  if (!input || !results) return;
  const query = input.value.trim().toLocaleLowerCase();
  if (!query) {
    results.replaceChildren();
    results.hidden = true;
    return;
  }
  const matches = medicineCatalog.filter(item =>
    String(item.generic_name || "").toLocaleLowerCase().includes(query) ||
    String(item.drug_code || "").toLocaleLowerCase().includes(query)
  ).slice(0, 15);
  results.replaceChildren();
  matches.forEach(item => {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "medicine-search-option";
    option.setAttribute("role", "option");
    const name = document.createElement("strong");
    name.textContent = item.generic_name;
    const meta = document.createElement("small");
    meta.textContent = `PMBI code: ${item.drug_code} · Pack: ${item.unit_size} · MRP: ₹${Number(item.mrp_inr).toFixed(2)}`;
    option.append(name, meta);
    option.addEventListener("click", () => {
      input.value = item.generic_name;
      input.dataset.selectedDrugCode = String(item.drug_code);
      input.dataset.selectedGenericName = item.generic_name;
      results.hidden = true;
      updateMedicineCatalogInfo();
    });
    results.appendChild(option);
  });
  if (!matches.length) {
    const empty = document.createElement("p");
    empty.className = "medicine-search-empty";
    empty.textContent = "No PM Jan Aushadhi match. You can enter this medicine as a custom name.";
    results.appendChild(empty);
  }
  results.hidden = false;
}

function updateMedicineCatalogInfo() {
  const input = document.getElementById("handover-medicine-name");
  const details = document.getElementById("handover-medicine-catalog-details");
  if (!input || !details) return;
  const value = input.value.trim();
  if (!value) {
    details.textContent = "Search by generic medicine name or PMBI drug code. If not listed, type a custom medicine name.";
    return;
  }
  const code = input.dataset.selectedDrugCode;
  const matches = code
    ? medicineCatalog.filter(item => String(item.drug_code) === code && item.generic_name === value)
    : medicineCatalog.filter(item => item.generic_name === value);
  if (!matches.length) {
    details.textContent = "Custom medicine entry — verify exact generic name, strength and formulation against the current prescription/MAR.";
    return;
  }
  details.textContent = matches.map(item =>
    `PMBI code: ${item.drug_code} · Pack: ${item.unit_size} · MRP: ₹${Number(item.mrp_inr).toFixed(2)}`
  ).join(" | ");
}

function updateMedicationRiskColor(control) {
  if (!control || control.dataset.handoverField !== "risk_category") return;
  control.classList.remove("risk-value-high","risk-value-medium","risk-value-low");
  if (["high","medium","low"].includes(control.value)) control.classList.add(`risk-value-${control.value}`);
  else if (control.value === "critical") control.classList.add("risk-value-high");
}

function attachClinicalSuggestions(control, section, fieldKey) {
  const options = clinicalSuggestions[fieldKey];
  if (!options) return control;

  let select = control;
  if (control.tagName !== "SELECT") {
    select = document.createElement("select");
    select.id = control.id;
    select.name = control.name;
    select.className = control.className;
    Array.from(control.attributes).forEach(attribute => {
      if (attribute.name !== "type" && attribute.name !== "placeholder") select.setAttribute(attribute.name, attribute.value);
    });
    select.required = control.required;
    select.disabled = control.disabled;
    select.dataset.handoverField = fieldKey;
    select.setAttribute("aria-label", `${fieldKey.replaceAll("_"," ")} — select an option`);
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Select an option";
    select.appendChild(placeholder);
    control.replaceWith(select);
  } else {
    select.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Select an option";
    select.appendChild(placeholder);
  }

  options.forEach(value => {
    const option = document.createElement("option");
    const normalized = fieldKey === "risk_category" ? value.toLowerCase() : value;
    option.value = normalized;
    option.textContent = value;
    select.appendChild(option);
  });
  select.dataset.handoverField = fieldKey;
  select.setAttribute("aria-label", `${fieldKey.replaceAll("_"," ")} — select an option`);
  return select;
}


const dueCountdownFields = new Set(["next_iv_fluid_change_due","next_blood_monitoring_due","next_line_device_change_or_review_due"]);

function updateDueCountdown(element) {
  const raw = element.dataset.dueCountdown || "";
  const dueAt = new Date(raw).getTime();
  element.classList.remove("is-due-soon","is-overdue");
  if (!raw || !Number.isFinite(dueAt)) {
    element.textContent = "Set due date and time to start timer.";
    return;
  }
  const remaining = dueAt - Date.now();
  if (remaining <= 0) {
    const elapsed = Math.floor(Math.abs(remaining) / 1000);
    const hours = Math.floor(elapsed / 3600);
    const minutes = Math.floor((elapsed % 3600) / 60);
    const seconds = elapsed % 60;
    element.classList.add("is-overdue");
    element.textContent = `OVERDUE · ${String(hours).padStart(2,"0")}h ${String(minutes).padStart(2,"0")}m ${String(seconds).padStart(2,"0")}s`;
    return;
  }
  const totalMinutes = Math.floor(remaining / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (remaining <= 72 * 60 * 60 * 1000) element.classList.add("is-due-soon");
  element.textContent = `Time remaining · ${days ? `${days}d ` : ""}${hours}h ${minutes}m`;
}

function refreshDueCountdowns() {
  document.querySelectorAll("[data-due-countdown]").forEach(updateDueCountdown);
}

function attachDueCountdown(control) {
  if (control.dataset.dueTimerAttached === "true") return;
  const timer = document.createElement("span");
  timer.className = "handover-due-countdown";
  timer.dataset.dueCountdown = control.value || "";
  control.insertAdjacentElement("afterend", timer);
  control.dataset.dueTimerAttached = "true";
  const refresh = () => {
    timer.dataset.dueCountdown = control.value || "";
    updateDueCountdown(timer);
  };
  control.addEventListener("input", refresh);
  control.addEventListener("change", refresh);
  refresh();
}

function toLocalDateTimeValue(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0,16);
}

function attachAutoTimestamp(control) {
  if (control.dataset.autoNowAttached === "true") return;
  control.addEventListener("focus", () => {
    if (!control.value) {
      control.value = toLocalDateTimeValue();
      control.dispatchEvent(new Event("input", { bubbles: true }));
      control.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
  control.dataset.autoNowAttached = "true";
}

function autoFillSBAR() {
  if (!selectedAdmission) {
    alert("Pehle patient select karein.");
    return;
  }

  const vitals = collectSectionData("Vitals & Nursing Assessment");
  const pending = collectSectionData("Pending Nursing Tasks");
  const safety = collectSectionData("Patient Safety, Investigations & Events");
  const patient = Array.isArray(selectedAdmission.patient) ? selectedAdmission.patient[0] : selectedAdmission.patient;
  const lines = (entries) => entries.filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== "")
    .map(([label, value]) => `${label}: ${String(value).trim()}`);

  const situation = lines([
    ["Patient", patient?.full_name],
    ["Patient ID", patient?.patient_number],
    ["Bed", selectedAdmission.bed_number],
    ["Admission status", selectedAdmission.status],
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

  const values = { situation, background, assessment, recommendation };
  const section = getSection("SBAR Handover");
  let filled = 0;
  let preserved = 0;
  Object.entries(values).forEach(([key, value]) => {
    const control = section?.querySelector(`[data-handover-field="${key}"]`);
    if (!control || !value) return;
    if (control.value.trim()) {
      preserved += 1;
      return;
    }
    control.value = value;
    control.dispatchEvent(new Event("input", { bubbles: true }));
    control.dispatchEvent(new Event("change", { bubbles: true }));
    filled += 1;
  });

  const status = section?.querySelector("[data-sbar-autofill-status]");
  if (status) {
    status.textContent = filled
      ? `Auto-Fill complete: ${filled} section(s) filled from information already entered. Review and edit before saving.${preserved ? ` ${preserved} existing section(s) were preserved.` : ""}`
      : preserved
        ? "Existing SBAR text was preserved. No empty section had enough entered information to fill."
        : "No available information to fill SBAR. Enter verified patient details and nursing assessment first.";
  }
}

function prepareClinicalFields() {
  const titles = [
    "Vitals & Nursing Assessment", "SBAR Handover", "Medication Handover", "IV Fluids & Infusions",
    "Blood Transfusion", "Lines, Tubes & Drains",
    "Patient Safety, Investigations & Events", "Pending Nursing Tasks",
    "Common Ward Handover"
  ];
  loadMedicineCatalog().catch(showWorkflowError);
  const sbarSection = getSection("SBAR Handover");
  if (sbarSection && !sbarSection.querySelector("[data-sbar-autofill]")) {
    const autoFillRow = document.createElement("div");
    autoFillRow.className = "handover-action-row";
    const autoFillButton = document.createElement("button");
    autoFillButton.type = "button";
    autoFillButton.className = "handover-secondary-button";
    autoFillButton.dataset.sbarAutofill = "true";
    autoFillButton.textContent = "Auto-Fill SBAR";
    autoFillButton.addEventListener("click", autoFillSBAR);
    const autoFillStatus = document.createElement("p");
    autoFillStatus.className = "handover-helper-text";
    autoFillStatus.dataset.sbarAutofillStatus = "true";
    autoFillStatus.setAttribute("role", "status");
    autoFillStatus.setAttribute("aria-live", "polite");
    autoFillStatus.textContent = "Fills only empty SBAR fields from verified information already entered above. Review before saving.";
    autoFillRow.append(autoFillButton, autoFillStatus);
    sbarSection.appendChild(autoFillRow);
  }

  titles.forEach(title => {
    const section = getSection(title);
    if (!section) return;
    section.querySelectorAll("label").forEach(label => {
      let control = label.querySelector("input, textarea, select");
      if (!control) return;
      const labelText = Array.from(label.childNodes)
        .filter(node => node.nodeType === Node.TEXT_NODE)
        .map(node => node.textContent.trim())
        .find(Boolean) || label.textContent.trim();
      control.dataset.handoverField = control.dataset.handoverField || slugify(labelText);
      control.disabled = false;
      control = attachClinicalSuggestions(control, section, control.dataset.handoverField);
      if (dueCountdownFields.has(control.dataset.handoverField)) attachDueCountdown(control);
      if (control.dataset.autoNow === "true") attachAutoTimestamp(control);
      if (control.dataset.handoverField === "risk_category") {
        control.addEventListener("change",() => updateMedicationRiskColor(control));
        updateMedicationRiskColor(control);
      }
    });
  });

  const patientActions = document.createElement("div");
  patientActions.className = "handover-action-row";
  const savePatient = document.createElement("button");
  savePatient.type = "button";
  savePatient.className = "handover-primary-button";
  savePatient.textContent = "Save Patient Handover";
  savePatient.addEventListener("click", () => savePatientHandover().catch(showWorkflowError));
  patientActions.appendChild(savePatient);
  const featureSection = getSection("Patient Safety & Follow-up Sections");
  if (featureSection) featureSection.after(patientActions);

  const wardSection = getSection("Common Ward Handover");
  if (wardSection) {
    const saveWard = document.createElement("button");
    saveWard.type = "button";
    saveWard.className = "handover-primary-button";
    saveWard.textContent = "Save Ward Handover";
    saveWard.addEventListener("click", () => saveWardHandover().catch(showWorkflowError));
    wardSection.appendChild(saveWard);
  }

  const submitRow = document.createElement("div");
  submitRow.className = "handover-action-row";
  const submit = document.createElement("button");
  submit.type = "button";
  submit.className = "handover-primary-button";
  submit.textContent = "Submit Complete Handover";
  submit.addEventListener("click", () => submitHandover().catch(showWorkflowError));
  submitRow.appendChild(submit);
  if (wardSection) wardSection.after(submitRow);
}

function collectSectionData(title) {
  const section = getSection(title);
  const result = {};
  if (!section) return result;
  section.querySelectorAll("[data-handover-field]").forEach(control => {
    const key = control.dataset.handoverField;
    result[key] = control.type === "checkbox" ? control.checked : control.value.trim();
  });
  return result;
}

function fillSectionData(title, values = {}) {
  const section = getSection(title);
  if (!section) return;
  section.querySelectorAll("[data-handover-field]").forEach(control => {
    const key = control.dataset.handoverField;
    if (!(key in values)) return;
    if (control.type === "checkbox") control.checked = Boolean(values[key]);
    else {
      const savedValue = values[key] ?? "";
      if (control.tagName === "SELECT" && savedValue && !Array.from(control.options).some(option => option.value === savedValue)) {
        const legacyOption = document.createElement("option");
        legacyOption.value = savedValue;
        legacyOption.textContent = savedValue;
        control.appendChild(legacyOption);
      }
      control.value = savedValue;
    }
    updateMedicationRiskColor(control);
    const dueTimer = control.nextElementSibling?.matches?.("[data-due-countdown]") ? control.nextElementSibling : null;
    if (dueTimer) {
      dueTimer.dataset.dueCountdown = control.value || "";
      updateDueCountdown(dueTimer);
    }
  });
}

function clearPatientFields() {
  [
    "SBAR Handover", "Medication Handover", "IV Fluids & Infusions",
    "Blood Transfusion", "Lines, Tubes & Drains",
    "Patient Safety, Investigations & Events", "Pending Nursing Tasks"
  ].forEach(title => fillSectionData(title, {}));
}

function renderSelectedPatient() {
  const target = document.getElementById("handover-selected-patient");
  if (!target) return;
  if (!selectedAdmission) {
    target.className = "handover-empty-inline";
    target.textContent = "Select a patient above to prepare their handover.";
    return;
  }
  const patient = Array.isArray(selectedAdmission.patient) ? selectedAdmission.patient[0] : selectedAdmission.patient;
  const details = [
    patient?.patient_number ? `Patient ID: ${patient.patient_number}` : "",
    selectedAdmission.bed_number ? `Bed: ${selectedAdmission.bed_number}` : "",
    patient?.gender || ""
  ].filter(Boolean);
  target.className = "handover-selected-patient-details";
  target.textContent = [patient?.full_name || "Patient name unavailable", ...details].join(" · ");
}

function renderAdmissions(admissions) {
  admissionsById.clear();
  admissions.forEach(admission => admissionsById.set(String(admission.id), admission));
  if (selectedAdmission && !admissionsById.has(String(selectedAdmission.id))) selectedAdmission = null;

  [
    document.getElementById("handover-prepare-patient-list"),
    document.getElementById("handover-ward-patient-list")
  ].filter(Boolean).forEach(container => {
    container.replaceChildren();
    if (!admissions.length) {
      emptyMessage(container, "No active patient admissions are assigned to your duty ward today.");
      return;
    }
    admissions.forEach(admission => {
      const patient = Array.isArray(admission.patient) ? admission.patient[0] : admission.patient;
      const card = document.createElement("article");
      card.className = "handover-patient-card";
      const heading = document.createElement("strong");
      heading.textContent = patient?.full_name || "Patient name unavailable";
      const details = document.createElement("p");
      details.textContent = [
        patient?.patient_number ? `Patient ID: ${patient.patient_number}` : "",
        admission.bed_number ? `Bed: ${admission.bed_number}` : "",
        patient?.gender || ""
      ].filter(Boolean).join(" · ");
      const status = document.createElement("span");
      status.className = "handover-patient-status";
      status.textContent = admission.status || "Admitted";
      const progress = patientProgressByAdmission.get(String(admission.id));
      const handoverProgress = document.createElement("span");
      handoverProgress.className = `handover-patient-status ${progress?.acknowledged ? "is-acknowledged" : "is-pending"}`;
      handoverProgress.textContent = progress?.label || "No handover saved yet";
      const select = document.createElement("button");
      select.type = "button";
      select.className = "handover-select-patient";
      select.dataset.selectAdmission = admission.id;
      select.textContent = selectedAdmission?.id === admission.id ? "Selected" : "Select patient";
      select.setAttribute("aria-pressed", String(selectedAdmission?.id === admission.id));
      card.classList.toggle("is-selected", selectedAdmission?.id === admission.id);
      card.append(heading, details, status, handoverProgress, select);
      container.appendChild(card);
    });
  });
  renderSelectedPatient();
}

async function loadTodayHandoverProgress(hospitalId, wardId) {
  patientProgressByAdmission.clear();
  wardHandoverProgress = null;
  const target = document.getElementById("handover-ward-progress");
  if (!target) return;
  if (!wardId) {
    emptyMessage(target, "No scheduled ward assignment is available today.");
    return;
  }
  const { data: handovers, error } = await supabase.from("nursing_handovers")
    .select("id,status,created_at")
    .eq("hospital_id", hospitalId)
    .eq("ward_id", wardId)
    .eq("handover_date", today)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const ids = (handovers || []).map(item => item.id);
  if (!ids.length) {
    emptyMessage(target, "No common ward handover has been saved today.");
    renderAdmissions(Array.from(admissionsById.values()));
    return;
  }
  const [patientRows, wardRows, acknowledgements, events] = await Promise.all([
    supabase.from("nursing_handover_patients").select("id,handover_id,admission_id").in("handover_id", ids),
    supabase.from("nursing_handover_ward").select("handover_id,status").in("handover_id", ids),
    supabase.from("nursing_handover_acknowledgements").select("handover_id,scope_type,handover_patient_id").in("handover_id", ids),
    supabase.from("nursing_handover_events").select("id,handover_id,target_id,event_type,event_data").in("handover_id", ids)
  ]);
  if (patientRows.error) throw patientRows.error;
  if (wardRows.error) throw wardRows.error;
  if (acknowledgements.error) throw acknowledgements.error;
  if (events.error) throw events.error;
  const handoverById = new Map(handovers.map(item => [item.id,item]));
  const patientAckIds = new Set((acknowledgements.data || []).filter(item => item.scope_type === "patient").map(item => item.handover_patient_id));
  const clarificationRequests = (events.data || []).filter(item => item.event_type === "clarification_requested");
  const clarificationReplies = (events.data || []).filter(item => item.event_type === "clarification_response");
  const responded = new Set(clarificationReplies.map(item => item.event_data?.reply_to).filter(Boolean));
  const pendingTargets = new Set(clarificationRequests.filter(item => !responded.has(item.id)).map(item => item.target_id));
  const orderedPatientRows = [...(patientRows.data || [])].sort((a,b) =>
    new Date(handoverById.get(b.handover_id)?.created_at || 0) - new Date(handoverById.get(a.handover_id)?.created_at || 0)
  );
  orderedPatientRows.forEach(item => {
    if (patientProgressByAdmission.has(String(item.admission_id))) return;
    const parent = handoverById.get(item.handover_id);
    const acknowledged = patientAckIds.has(item.id);
    patientProgressByAdmission.set(String(item.admission_id), {
      acknowledged,
      label: pendingTargets.has(item.id) ? "Clarification pending" : acknowledged ? "Acknowledged" : parent?.status === "draft" ? "Draft saved" : "Awaiting acknowledgement"
    });
  });
  const wardAckIds = new Set((acknowledgements.data || []).filter(item => item.scope_type === "ward").map(item => item.handover_id));
  const latestWard = (wardRows.data || []).sort((a,b) =>
    new Date(handoverById.get(b.handover_id)?.created_at || 0) - new Date(handoverById.get(a.handover_id)?.created_at || 0)
  )[0];
  if (latestWard) {
    const parent = handoverById.get(latestWard.handover_id);
    wardHandoverProgress = wardAckIds.has(latestWard.handover_id)
      ? "Common ward handover acknowledged."
      : parent?.status === "draft"
        ? "Common ward handover saved as draft; awaiting submission."
        : "Common ward handover is awaiting acknowledgement.";
    emptyMessage(target, wardHandoverProgress);
  } else {
    emptyMessage(target, "No common ward handover has been saved today.");
  }
  renderAdmissions(Array.from(admissionsById.values()));
}

async function loadAssignedWardAdmissions(hospitalId, wardId, duty) {
  if (!duty || duty.status !== "scheduled" || !wardId || duty.ward_id !== wardId) {
    patientProgressByAdmission.clear();
    renderAdmissions([]);
    const target = document.getElementById("handover-ward-progress");
    if (target) emptyMessage(target, "No scheduled ward assignment is available today.");
    return [];
  }
  const { data, error } = await supabase.from("admissions")
    .select("id, ward_id, bed_number, admission_date, status, patient:patients!admissions_patient_hospital_fkey(patient_number, full_name, gender)")
    .eq("hospital_id", hospitalId).eq("ward_id", wardId).is("discharge_date", null).order("bed_number");
  if (error) throw error;
  renderAdmissions(data || []);
  await loadTodayHandoverProgress(hospitalId, wardId);
  return data || [];
}

async function ensureDraftHandover() {
  if (!staffContext || !dutyContext || dutyContext.status !== "scheduled" || !dutyContext.ward_id) {
    throw new Error("A scheduled ward duty is required before preparing handover.");
  }
  if (currentHandover?.status && currentHandover.status !== "draft") {
    throw new Error("This handover has already been submitted and can no longer be edited.");
  }
  if (currentHandover?.id) return currentHandover;

  let query = supabase.from("nursing_handovers").select("id,status")
    .eq("hospital_id", profileContext.hospital_id)
    .eq("ward_id", dutyContext.ward_id)
    .eq("handover_date", today)
    .eq("outgoing_staff_id", staffContext.id)
    .neq("status", "cancelled");
  query = dutyContext.shift_id ? query.eq("shift_id", dutyContext.shift_id) : query.is("shift_id", null);
  const { data: existing, error: lookupError } = await query.limit(1).maybeSingle();
  if (lookupError) throw lookupError;
  if (existing) {
    currentHandover = existing;
    if (existing.status !== "draft") {
      throw new Error("A handover for this shift has already been submitted. It cannot be edited or duplicated.");
    }
    return existing;
  }

  const { data, error } = await supabase.from("nursing_handovers").insert({
    hospital_id: profileContext.hospital_id,
    ward_id: dutyContext.ward_id,
    handover_date: today,
    shift_id: dutyContext.shift_id || null,
    outgoing_staff_id: staffContext.id,
    status: "draft"
  }).select("id,status").single();
  if (error?.code === "23505") {
    let retry = supabase.from("nursing_handovers").select("id,status")
      .eq("hospital_id", profileContext.hospital_id)
      .eq("ward_id", dutyContext.ward_id)
      .eq("handover_date", today)
      .eq("outgoing_staff_id", staffContext.id);
    retry = dutyContext.shift_id ? retry.eq("shift_id", dutyContext.shift_id) : retry.is("shift_id", null);
    const { data: racedDraft, error: retryError } = await retry.limit(1).maybeSingle();
    if (retryError) throw retryError;
    if (racedDraft?.status === "draft") {
      currentHandover = racedDraft;
      return racedDraft;
    }
  }
  if (error) throw error;
  currentHandover = data;
  const eventResult = await appendEvent(data.id, "handover_created");
  if (eventResult.error) reportAuditFailure(eventResult.error);
  return data;
}

const permanentRequiredFields = new Set([
  "vital_blood_pressure","vital_pulse_rate","vital_respiratory_rate","vital_temperature","vital_spo2","vitals_recorded_at","situation","assessment"
]);

function setConditionalRequired(sectionTitle, fieldKey, required) {
  const section = getSection(sectionTitle);
  const control = section?.querySelector(`[data-handover-field="${fieldKey}"]`);
  if (!control) return;
  const label = control.closest("label");
  const shouldRequire = permanentRequiredFields.has(fieldKey) || required;
  control.required = shouldRequire;
  control.setAttribute("aria-required", shouldRequire ? "true" : "false");
  if (!label) return;
  label.classList.toggle("is-required", shouldRequire);
  let marker = label.querySelector(":scope > .required-indicator");
  if (shouldRequire && !permanentRequiredFields.has(fieldKey) && !marker) {
    marker = document.createElement("span");
    marker.className = "required-indicator";
    marker.textContent = " *";
    label.insertBefore(marker, control);
  } else if (!shouldRequire && marker) marker.remove();
}

function validateConditionalHandoverFields() {
  const medication=collectSectionData("Medication Handover"), iv=collectSectionData("IV Fluids & Infusions"),
    blood=collectSectionData("Blood Transfusion"), lines=collectSectionData("Lines, Tubes & Drains"),
    tasks=collectSectionData("Pending Nursing Tasks");
  const conditions=[
    ["Medication Handover","dose",!!medication.medicine_name],
    ["Medication Handover","route",!!medication.medicine_name],
    ["Medication Handover","frequency",!!medication.medicine_name],
    ["Medication Handover","medication_status",!!medication.medicine_name],
    ["IV Fluids & Infusions","fluid_status",!!iv.fluid_infusion_name],
    ["IV Fluids & Infusions","current_rate",!!iv.fluid_infusion_name],
    ["Blood Transfusion","blood_component",!!blood.transfusion_status&&blood.transfusion_status!=="Not started"],
    ["Blood Transfusion","start_completion_time",!!blood.transfusion_status&&blood.transfusion_status!=="Not started"],
    ["Lines, Tubes & Drains","site_location",!!lines.device_type],
    ["Lines, Tubes & Drains","patency_condition",!!lines.device_type],
    ["Pending Nursing Tasks","priority",!!tasks.task_action],
    ["Pending Nursing Tasks","responsible_nurse",!!tasks.task_action],
    ["Pending Nursing Tasks","due_time",!!tasks.task_action],
    ["Pending Nursing Tasks","completion_status_reason_pending",!!tasks.task_action]
  ];
  conditions.forEach(([section,key,required])=>setConditionalRequired(section,key,required));
  const missing=[];
  conditions.forEach(([section,key,required])=>{
    if(!required)return;
    const control=getSection(section)?.querySelector(`[data-handover-field="${key}"]`);
    if(control&&!String(control.value||"").trim()){
      const label=control.closest("label")?.childNodes[0]?.textContent?.replace("*","").trim()||key.replaceAll("_"," ");
      missing.push(label);
    }
  });
  if(missing.length)throw new Error("Selected clinical details ke liye required fields (*) complete karein: "+[...new Set(missing)].join(", "));
}

async function savePatientHandover() {
  if (!selectedAdmission) throw new Error("Pehle patient select karein.");
  const handover = await ensureDraftHandover();
  const sbarData = collectSectionData("SBAR Handover");
  if (!sbarData.situation || !sbarData.assessment) {
    throw new Error("Situation aur Assessment required hain. Dono complete karke save karein.");
  }
  const vitalsData = collectSectionData("Vitals & Nursing Assessment");
  const requiredVitals = [
    ["vital_blood_pressure","Blood Pressure"],
    ["vital_pulse_rate","Pulse Rate"],
    ["vital_respiratory_rate","Respiratory Rate"],
    ["vital_temperature","Temperature"],
    ["vital_spo2","SpO₂"],
    ["vitals_recorded_at","Observation date & time"]
  ];
  const missingVitals = requiredVitals.filter(([key]) => !vitalsData[key]);
  if (missingVitals.length) {
    const names = missingVitals.map(([,label]) => label).join(", ");
    throw new Error("Vitals handover ke liye required fields (*) complete karein: " + names);
  }
  validateConditionalHandoverFields();
  const medicationData = collectSectionData("Medication Handover");
  const selectedMedicine = medicationData.medicine_name || "";
  const medicineInput = document.getElementById("handover-medicine-name");
  const selectedDrugCode = medicineInput?.dataset.selectedDrugCode || "";
  const matchingMedicines = selectedMedicine ? medicineCatalog.filter(item =>
    item.generic_name === selectedMedicine && (!selectedDrugCode || String(item.drug_code) === selectedDrugCode)
  ) : [];
  medicationData.catalog_reference = matchingMedicines.length ? {
    source: "PMBI",
    drug_codes: [...new Set(matchingMedicines.map(item => item.drug_code))],
    unit_sizes: [...new Set(matchingMedicines.map(item => item.unit_size))],
    mrp_inr: [...new Set(matchingMedicines.map(item => item.mrp_inr))],
    therapeutic_group: matchingMedicines[0].therapeutic_group
  } : selectedMedicine ? {
    source: "CUSTOM",
    custom_entry: true,
    verification_required: "Verify medicine name, strength and formulation against current prescription/MAR."
  } : null;
  const clinicalData = {
    vitals_assessment: collectSectionData("Vitals & Nursing Assessment"),
    sbar: sbarData,
    medication: medicationData,
    iv_fluids: collectSectionData("IV Fluids & Infusions"),
    transfusion: collectSectionData("Blood Transfusion"),
    lines_tubes_drains: collectSectionData("Lines, Tubes & Drains"),
    patient_safety: collectSectionData("Patient Safety, Investigations & Events"),
    pending_tasks: collectSectionData("Pending Nursing Tasks")
  };
  const patientSnapshot = {
    patient_name: (Array.isArray(selectedAdmission.patient) ? selectedAdmission.patient[0] : selectedAdmission.patient)?.full_name || "Patient name unavailable",
    patient_number: (Array.isArray(selectedAdmission.patient) ? selectedAdmission.patient[0] : selectedAdmission.patient)?.patient_number || null,
    gender: (Array.isArray(selectedAdmission.patient) ? selectedAdmission.patient[0] : selectedAdmission.patient)?.gender || null,
    bed_number: selectedAdmission.bed_number || null
  };
  const { data: existingPatientHandover, error: existingError } = await supabase.from("nursing_handover_patients")
    .select("id")
    .eq("handover_id", handover.id)
    .eq("admission_id", selectedAdmission.id)
    .maybeSingle();
  if (existingError) throw existingError;
  let saved;
  if (existingPatientHandover) {
    const { data, error } = await supabase.from("nursing_handover_patients")
      .update({
        patient_snapshot: patientSnapshot,
        clinical_data: clinicalData,
        status: "pending",
      })
      .eq("id", existingPatientHandover.id)
      .select("id").single();
    if (error) throw error;
    saved = data;
  } else {
    const { data, error } = await supabase.from("nursing_handover_patients")
      .insert({
        handover_id: handover.id,
        hospital_id: profileContext.hospital_id,
        admission_id: selectedAdmission.id,
        patient_snapshot: patientSnapshot,
        clinical_data: clinicalData,
        status: "pending"
      })
      .select("id").single();
    if (error) throw error;
    saved = data;
  }
  const eventResult = await appendEvent(handover.id, "patient_handover_saved", "patient", saved.id, { admission_id: selectedAdmission.id });
  if (eventResult.error) reportAuditFailure(eventResult.error);
  setText("handover-data-status", "Patient handover saved as draft.");
  alert("Patient handover saved.");
}

async function saveWardHandover() {
  const handover = await ensureDraftHandover();
  const wardData = collectSectionData("Common Ward Handover");
  const { data: existingWardHandover, error: existingError } = await supabase.from("nursing_handover_ward")
    .select("id").eq("handover_id", handover.id).maybeSingle();
  if (existingError) throw existingError;
  let saved;
  if (existingWardHandover) {
    const { data, error } = await supabase.from("nursing_handover_ward")
      .update({ ward_data: wardData, status: "pending" })
      .eq("id", existingWardHandover.id).select("id").single();
    if (error) throw error;
    saved = data;
  } else {
    const { data, error } = await supabase.from("nursing_handover_ward")
      .insert({ handover_id: handover.id, hospital_id: profileContext.hospital_id, ward_data: wardData, status: "pending" })
      .select("id").single();
    if (error) throw error;
    saved = data;
  }
  const eventResult = await appendEvent(handover.id, "ward_handover_saved", "ward", saved.id);
  if (eventResult.error) reportAuditFailure(eventResult.error);
  setText("handover-data-status", "Common ward handover saved as draft.");
  alert("Ward handover saved.");
}

async function submitHandover() {
  const handover = await ensureDraftHandover();
  const [patientsResult, wardResult] = await Promise.all([
    supabase.from("nursing_handover_patients").select("id", { count: "exact", head: true }).eq("handover_id", handover.id),
    supabase.from("nursing_handover_ward").select("id", { count: "exact", head: true }).eq("handover_id", handover.id)
  ]);
  if (patientsResult.error) throw patientsResult.error;
  if (wardResult.error) throw wardResult.error;
  if (!patientsResult.count || !wardResult.count) throw new Error("Submit se pehle kam se kam ek patient handover aur Common Ward Handover save karein.");
  const { error } = await supabase.from("nursing_handovers")
    .update({ status: "submitted" })
    .eq("id", handover.id);
  if (error) throw error;
  currentHandover = { ...handover, status: "submitted" };
  const eventResult = await appendEvent(handover.id, "handover_submitted");
  if (eventResult.error) reportAuditFailure(eventResult.error);
  setText("handover-data-status", "Handover submitted and available for the receiving nurse.");
  alert("Handover submitted successfully.");
  await loadDashboardSummary();
}

function addText(parent, tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = value;
  parent.appendChild(node);
  return node;
}

async function loadIncomingHandovers() {
  const container = document.getElementById("handover-incoming-patient-list");
  if (!container || !staffContext || !dutyContext?.ward_id) return;
  document.querySelectorAll("#handover-view-receive .handover-panel").forEach(section => {
    if (!section.contains(container) && section.id !== "handover-live-incoming-review") section.hidden = true;
  });
  const { data, error } = await supabase.from("nursing_handovers")
    .select("id,handover_date,status,created_at,outgoing_staff_id,ward_id,shift_id")
    .eq("hospital_id", profileContext.hospital_id)
    .eq("ward_id", dutyContext.ward_id)
    .eq("handover_date", today)
    .in("status", ["submitted", "partially_acknowledged"])
    .neq("outgoing_staff_id", staffContext.id)
    .order("created_at", { ascending: false });
  if (error) throw error;
  container.replaceChildren();
  if (!data?.length) {
    emptyMessage(container, "No incoming handovers are pending for your assigned ward today.");
    return;
  }
  data.forEach(handover => {
    const card = document.createElement("article");
    card.className = "handover-history-record";
    const info = document.createElement("div");
    addText(info, "strong", "", "Submitted ward handover");
    addText(info, "small", "", `Date: ${handover.handover_date} · Status: ${handover.status}`);
    const open = document.createElement("button");
    open.type = "button";
    open.className = "handover-secondary-button";
    open.textContent = "Review handover";
    open.addEventListener("click", () => loadIncomingHandover(handover.id).catch(showWorkflowError));
    card.append(info, open);
    container.appendChild(card);
  });
}

async function loadIncomingHandover(handoverId) {
  const { data: handover, error } = await supabase.from("nursing_handovers")
    .select("id,hospital_id,ward_id,handover_date,status,outgoing_staff_id")
    .eq("id", handoverId).single();
  if (error) throw error;
  const [patients, ward, acknowledgements, events] = await Promise.all([
    supabase.from("nursing_handover_patients").select("id,admission_id,patient_snapshot,clinical_data,status").eq("handover_id", handoverId),
    supabase.from("nursing_handover_ward").select("id,ward_data,status").eq("handover_id", handoverId).maybeSingle(),
    supabase.from("nursing_handover_acknowledgements").select("id,scope_type,handover_patient_id").eq("handover_id", handoverId),
    supabase.from("nursing_handover_events").select("id,target_id,event_type,event_data,created_at,actor_id").eq("handover_id", handoverId).order("created_at", { ascending: true })
  ]);
  if (patients.error) throw patients.error;
  if (ward.error) throw ward.error;
  if (acknowledgements.error) throw acknowledgements.error;
  if (events.error) throw events.error;
  selectedIncomingHandover = handover;
  incomingPatients = patients.data || [];
  renderIncomingReview(ward.data, acknowledgements.data || [], events.data || []);
}

function renderClinicalData(target, data) {
  const sectionLabels = {
    vitals_assessment: "Vitals & Nursing Assessment",
    sbar: "SBAR",
    medication: "Medication Handover",
    iv_fluids: "IV Fluids & Infusions",
    transfusion: "Blood Transfusion",
    lines_tubes_drains: "Lines, Tubes & Drains",
    patient_safety: "Patient Safety & Investigations",
    pending_tasks: "Pending Nursing Tasks"
  };
  Object.entries(data || {}).forEach(([sectionKey, fields]) => {
    if (!fields || typeof fields !== "object") return;
    const values = Object.entries(fields).filter(([,value]) => value !== "" && value !== null && value !== undefined && value !== false);
    if (!values.length) return;
    const group = document.createElement("div");
    group.className = "handover-clinical-summary";
    addText(group, "h4", "", sectionLabels[sectionKey] || sectionKey.replaceAll("_"," "));
    values.forEach(([key,value]) => {
      const row = document.createElement("p");
      const label = key.replaceAll("_"," ");
      if (key.includes("risk_category") && typeof value === "string") {
        addText(row, "strong", "", `${label}: `);
        const risk = document.createElement("span");
        const normalized = value.toLowerCase();
        risk.className = normalized.includes("high") ? "risk-high" : normalized.includes("medium") ? "risk-medium" : normalized.includes("low") ? "risk-low" : "";
        risk.textContent = value;
        row.appendChild(risk);
      } else {
        row.textContent = `${label}: ${typeof value === "boolean" ? "Yes" : String(value)}`;
      }
      group.appendChild(row);
      if (dueCountdownFields.has(key)) {
        const timer = document.createElement("span");
        timer.className = "handover-due-countdown";
        timer.dataset.dueCountdown = String(value);
        group.appendChild(timer);
        updateDueCountdown(timer);
      }
    });
    target.appendChild(group);
  });
}

function renderIncomingReview(wardRecord, acknowledgements, events = []) {
  let panel = document.getElementById("handover-live-incoming-review");
  if (!panel) {
    panel = document.createElement("section");
    panel.id = "handover-live-incoming-review";
    panel.className = "handover-panel";
    document.getElementById("handover-view-receive")?.appendChild(panel);
  }
  panel.replaceChildren();
  addText(panel, "h3", "", "Selected Handover — Patient-wise Review");
  const acknowledgedIds = new Set(acknowledgements.filter(a => a.scope_type === "patient").map(a => a.handover_patient_id));
  incomingPatients.forEach(record => {
    const card = document.createElement("article");
    card.className = "handover-history-record";
    const snapshot = record.patient_snapshot || {};
    const info = document.createElement("div");
    addText(info, "strong", "", snapshot.patient_name || "Patient");
    addText(info, "small", "", `Patient ID: ${snapshot.patient_number || "—"} · Bed: ${snapshot.bed_number || "—"}`);
    renderClinicalData(info, record.clinical_data);
    card.appendChild(info);
    const patientEvents = events.filter(item => item.target_id === record.id);
    const clarificationRequests = patientEvents.filter(item => item.event_type === "clarification_requested");
    const clarificationReplies = patientEvents.filter(item => item.event_type === "clarification_response");
    const pendingClarifications = clarificationRequests.filter(request =>
      !clarificationReplies.some(reply => reply.event_data?.reply_to === request.id)
    );
    clarificationRequests.forEach(request => {
      addText(card, "p", "handover-clarification-note", `Clarification requested: ${request.event_data?.message || "Details requested"}`);
      const reply = clarificationReplies.find(item => item.event_data?.reply_to === request.id);
      if (reply) addText(card, "p", "handover-clarification-reply", `Outgoing nurse reply: ${reply.event_data?.message || "Reply recorded"}`);
    });
    card.appendChild(info);
    if (acknowledgedIds.has(record.id)) {
      addText(card, "span", "handover-status-label status-pending", "Acknowledged");
    } else {
      const checklist = document.createElement("div");
      checklist.className = "handover-review-checklist";
      [
        "SBAR and current condition reviewed",
        "Medication and allergies checked against MAR",
        "IV, transfusion, lines and tubes reviewed",
        "Alerts, investigations and pending tasks reviewed",
        "Safety precautions and instructions reviewed"
      ].forEach(label => {
        const row = document.createElement("label");
        const input = document.createElement("input");
        input.type = "checkbox";
        input.required = true;
        row.append(input, document.createTextNode(label));
        checklist.appendChild(row);
      });
      const clarification = document.createElement("textarea");
      clarification.rows = 2;
      clarification.placeholder = "Request clarification from outgoing nurse (optional)";
      const requestClarification = document.createElement("button");
      requestClarification.type = "button";
      requestClarification.className = "handover-secondary-button";
      requestClarification.textContent = "Request Clarification";
      requestClarification.addEventListener("click", async () => {
        if (!clarification.value.trim()) {
          alert("Clarification request likhein.");
          return;
        }
        const result = await appendEvent(selectedIncomingHandover.id, "clarification_requested", "patient", record.id, { message: clarification.value.trim() });
        if (result.error) { reportAuditFailure(result.error); return; }
        await loadIncomingHandover(selectedIncomingHandover.id);
        alert("Clarification request recorded.");
      });
      const readBack = document.createElement("textarea");
      readBack.rows = 2;
      readBack.placeholder = "Required read-back confirmation";
      readBack.className = "handover-review-field";
      const ack = document.createElement("button");
      ack.type = "button";
      ack.className = "handover-primary-button";
      ack.textContent = "Acknowledge This Patient";
      ack.addEventListener("click", async () => {
        if (pendingClarifications.length) {
          alert("Pehle outgoing nurse se pending clarification ka reply lein.");
          return;
        }
        if (Array.from(checklist.querySelectorAll("input")).some(input => !input.checked) || !readBack.value.trim()) {
          alert("Sabhi review checks complete karein aur read-back likhein.");
          return;
        }
        await createAcknowledgement("patient", record.id, readBack.value.trim());
        await loadIncomingHandover(selectedIncomingHandover.id);
      });
      if (pendingClarifications.length) {
        addText(card, "span", "handover-status-label status-pending", "Clarification reply pending — acknowledgement locked");
      }
      ack.disabled = pendingClarifications.length > 0;
      card.append(checklist, clarification, requestClarification, readBack, ack);
    }
    panel.appendChild(card);
  });

  const wardCard = document.createElement("article");
  wardCard.className = "handover-panel";
  addText(wardCard, "h4", "", "Common Ward Handover");
  if (wardRecord) renderClinicalData(wardCard, { ward_information: wardRecord.ward_data });
  else addText(wardCard, "p", "handover-muted", "No common ward handover saved.");
  if (acknowledgements.some(a => a.scope_type === "ward")) {
    addText(wardCard, "span", "handover-status-label status-pending", "Ward handover acknowledged");
  } else if (wardRecord) {
    const checklist = document.createElement("div");
    checklist.className = "handover-review-checklist";
    ["Staffing and allocation reviewed","Bed status and transfers reviewed","Equipment, supplies and emergency readiness reviewed","Infection prevention and ward instructions reviewed"].forEach(label => {
      const row = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      row.append(input, document.createTextNode(label));
      checklist.appendChild(row);
    });
    const readBack = document.createElement("textarea");
    readBack.rows = 2;
    readBack.placeholder = "Ward handover read-back / notes";
    const ack = document.createElement("button");
    ack.type = "button";
    ack.className = "handover-primary-button";
    ack.textContent = "Acknowledge Ward Handover";
    ack.addEventListener("click", async () => {
      if (Array.from(checklist.querySelectorAll("input")).some(input => !input.checked)) {
        alert("Ward review checklist complete karein.");
        return;
      }
      await createAcknowledgement("ward", null, readBack.value.trim());
      await loadIncomingHandover(selectedIncomingHandover.id);
    });
    wardCard.append(checklist, readBack, ack);
  }
  panel.appendChild(wardCard);
}

async function createAcknowledgement(scopeType, patientId, readBack) {
  const { error } = await supabase.from("nursing_handover_acknowledgements").insert({
    handover_id: selectedIncomingHandover.id,
    hospital_id: profileContext.hospital_id,
    scope_type: scopeType,
    handover_patient_id: patientId,
    receiving_staff_id: staffContext.id,
    read_back: readBack
  });
  if (error) throw error;
  const eventResult = await appendEvent(selectedIncomingHandover.id, `${scopeType}_handover_acknowledged`, scopeType, patientId);
  if (eventResult.error) reportAuditFailure(eventResult.error);
  const [ackResult, patientResult] = await Promise.all([
    supabase.from("nursing_handover_acknowledgements").select("id,scope_type").eq("handover_id", selectedIncomingHandover.id),
    supabase.from("nursing_handover_patients").select("id").eq("handover_id", selectedIncomingHandover.id)
  ]);
  if (ackResult.error) throw ackResult.error;
  if (patientResult.error) throw patientResult.error;
  const patientAckCount = ackResult.data.filter(row => row.scope_type === "patient").length;
  const wardAck = ackResult.data.some(row => row.scope_type === "ward");
  const allPatientsAck = patientAckCount === patientResult.data.length;
  const newStatus = allPatientsAck && wardAck ? "completed" : "partially_acknowledged";
  const update = await supabase.from("nursing_handovers")
    .update({ status: newStatus })
    .eq("id", selectedIncomingHandover.id);
  if (update.error) throw update.error;
  alert(scopeType === "patient" ? "Patient handover acknowledged." : "Ward handover acknowledged.");
}

function renderHandoverHistory() {
  const list = document.getElementById("handover-history-list");
  const audit = document.getElementById("handover-audit-list");
  if (!list || !audit) return;
  const filters = document.querySelector(".handover-history-filters");
  const search = filters?.querySelector('input[type="search"]')?.value.trim().toLowerCase() || "";
  const from = filters?.querySelector('input[type="date"]')?.value || "";
  const to = filters?.querySelectorAll('input[type="date"]')[1]?.value || "";
  const selects = filters?.querySelectorAll("select") || [];
  const status = selects[0]?.value || "All statuses";
  const selectedStaffId = selects[1]?.value || "";
  const visible = historyHandovers.filter(item => {
    const ward = Array.isArray(item.ward) ? item.ward[0] : item.ward;
    const outgoing = historyStaffLabels.get(item.outgoing_staff_id) || "";
    const incoming = historyStaffLabels.get(item.incoming_staff_id) || "";
    const haystack = [item.id,item.handover_date,ward?.ward_name,historyPatientLabels.get(item.id) || "",outgoing,incoming].join(" ").toLowerCase();
    const staffMatch = !selectedStaffId || item.outgoing_staff_id === selectedStaffId || item.incoming_staff_id === selectedStaffId;
    return (!search || haystack.includes(search))
      && staffMatch
      && (!from || item.handover_date >= from)
      && (!to || item.handover_date <= to)
      && (status === "All statuses" || item.status === status.toLowerCase().replaceAll(" ","_"));
  });
  list.replaceChildren();
  if (!visible.length) emptyMessage(list, "No handover records match these filters.");
  visible.forEach(item => {
    const row = document.createElement("article");
    row.className = "handover-history-record";
    const ward = Array.isArray(item.ward) ? item.ward[0] : item.ward;
    addText(row, "strong", "", `${ward?.ward_name || "Ward"} · ${item.handover_date}`);
    addText(row, "small", "", `Record: ${item.id} · Patients: ${historyPatientLabels.get(item.id) || "Not listed"} · Status: ${item.status}`);
    list.appendChild(row);
  });
  const visibleIds = new Set(visible.map(item => item.id));
  const visibleEvents = historyEvents.filter(event => visibleIds.has(event.handover_id));
  const answeredClarifications = new Set(visibleEvents
    .filter(event => event.event_type === "clarification_response")
    .map(event => event.event_data?.reply_to).filter(Boolean));
  audit.replaceChildren();
  if (!visibleEvents.length) emptyMessage(audit, "No audit events match these handover records.");
  visibleEvents.forEach(event => {
    const row = document.createElement("article");
    row.className = "handover-audit-event";
    const body = document.createElement("div");
    addText(body, "strong", "", event.event_type.replaceAll("_", " "));
    addText(body, "p", "", `${new Date(event.created_at).toLocaleString()} · Actor: ${event.actor_id} · Scope: ${event.scope_type || "handover"}${event.target_id ? ` · Target: ${event.target_id}` : ""}`);
    if (event.event_data?.message) addText(body, "p", "", event.event_data.message);
    const parentHandover = historyHandovers.find(item => item.id === event.handover_id);
    if (staffContext && event.event_type === "clarification_requested" && !answeredClarifications.has(event.id) && parentHandover?.outgoing_staff_id === staffContext.id) {
      const reply = document.createElement("textarea");
      reply.rows = 2;
      reply.placeholder = "Reply to this clarification request";
      const sendReply = document.createElement("button");
      sendReply.type = "button";
      sendReply.className = "handover-secondary-button";
      sendReply.textContent = "Send Clarification Reply";
      sendReply.addEventListener("click", async () => {
        if (!reply.value.trim()) {
          alert("Reply likhein.");
          return;
        }
        const result = await appendEvent(event.handover_id, "clarification_response", "patient", event.target_id, { message: reply.value.trim(), reply_to: event.id });
        if (result.error) { reportAuditFailure(result.error); return; }
        await loadHandoverHistory();
      });
      body.append(reply, sendReply);
    }
    row.appendChild(body);
    audit.appendChild(row);
  });
}

async function loadHandoverHistory() {
  const list = document.getElementById("handover-history-list");
  const audit = document.getElementById("handover-audit-list");
  if (!list || !audit) return;
  const { data: handovers, error } = await supabase.from("nursing_handovers")
    .select("id,handover_date,status,created_at,outgoing_staff_id,incoming_staff_id,ward:wards(ward_name)")
    .eq("hospital_id", profileContext.hospital_id)
    .order("created_at", { ascending: false }).limit(1000);
  if (error) throw error;
  historyHandovers = handovers || [];
  historyPatientLabels = new Map();
  const { data: staffRows, error: staffError } = await supabase.from("nursing_staff")
    .select("id,employee_id,temp_employee_id,permanent_employee_id,full_name,employment_status")
    .eq("hospital_id",profileContext.hospital_id)
    .order("full_name",{ascending:true}).limit(1000);
  if (staffError) throw staffError;
  historyStaffRows = staffRows || [];
  historyStaffLabels = new Map(historyStaffRows.map(staff => [
    staff.id,
    [staff.full_name,staff.permanent_employee_id,staff.employee_id,staff.temp_employee_id,staff.employment_status]
      .filter(Boolean).join(" · ")
  ]));
  const ids = historyHandovers.map(item => item.id);
  if (ids.length) {
    const { data: patientRows, error: patientError } = await supabase.from("nursing_handover_patients")
      .select("handover_id,patient_snapshot")
      .in("handover_id", ids);
    if (patientError) throw patientError;
    (patientRows || []).forEach(row => {
      const snapshot = row.patient_snapshot || {};
      const label = [snapshot.patient_name,snapshot.patient_number,snapshot.bed_number].filter(Boolean).join(" · ");
      if (label) historyPatientLabels.set(row.handover_id,[historyPatientLabels.get(row.handover_id),label].filter(Boolean).join(" | "));
    });
    const { data: events, error: eventError } = await supabase.from("nursing_handover_events")
      .select("id,handover_id,actor_id,event_type,scope_type,target_id,created_at,event_data")
      .in("handover_id", ids).order("created_at", { ascending: false }).limit(500);
    if (eventError) throw eventError;
    historyEvents = events || [];
  } else {
    historyEvents = [];
  }
  const filters = document.querySelector(".handover-history-filters");
  if (filters && !filters.dataset.bound) {
    filters.dataset.bound = "true";
    const staffLabel = document.createElement("label");
    staffLabel.textContent = "Filter by nursing staff";
    const staffSelect = document.createElement("select");
    staffSelect.innerHTML = '<option value="">All nursing staff</option>';
    staffLabel.appendChild(staffSelect);
    filters.appendChild(staffLabel);
    filters.querySelectorAll("input,select").forEach(control => { control.disabled = false; });
    const searchInput = filters.querySelector('input[type="search"]');
    if (searchInput) searchInput.placeholder = "Search patient, handover ID or Nursing ID";
    filters.querySelectorAll("input,select").forEach(control => {
      control.addEventListener(control.type === "search" ? "input" : "change",renderHandoverHistory);
    });
    staffSelect.addEventListener("change",renderHandoverHistory);
    staffSelect.replaceChildren(new Option("All nursing staff",""));
    historyStaffRows.forEach(staff => {
      const nursingIds = [staff.permanent_employee_id,staff.employee_id,staff.temp_employee_id].filter(Boolean);
      const nursingId = nursingIds.join(" / ") || "ID pending";
      staffSelect.add(new Option(`${staff.full_name} · ${nursingId}`,staff.id));
    });
    const buttons = Array.from(document.querySelectorAll("#handover-view-history .handover-action-row button"));
    buttons.forEach((button,index) => {
      button.disabled = false;
      if (index === 0) {
        button.hidden = true;
        return;
      }
      button.addEventListener("click", () => {
        if (index === 0) renderHandoverHistory();
        else {
          filters.querySelectorAll("input").forEach(input => { input.value = ""; });
          filters.querySelectorAll("select").forEach(select => { select.selectedIndex = 0; });
          renderHandoverHistory();
        }
      });
    });
  }
  renderHandoverHistory();
}

async function loadDashboardSummary() {
  if (!staffContext || !dutyContext?.ward_id) return;
  const { data: handovers, error } = await supabase.from("nursing_handovers")
    .select("id,status").eq("hospital_id", profileContext.hospital_id)
    .eq("ward_id", dutyContext.ward_id).eq("handover_date", today);
  if (error) throw error;
  const ids = (handovers || []).map(item => item.id);
  const alertsResult = await supabase.from("nursing_handover_alerts")
    .select("id,handover_id,title,description,severity,status,created_at,created_by,due_at")
    .eq("hospital_id", profileContext.hospital_id)
    .neq("status", "resolved")
    .order("created_at", { ascending: false })
    .limit(100);
  if (alertsResult.error) throw alertsResult.error;
  const alerts = alertsResult.data || [];
  setText("handover-pending-count", (handovers || []).filter(item => item.status === "submitted" || item.status === "partially_acknowledged").length);
  setText("handover-critical-count", alerts.filter(item => item.severity === "critical" && item.status !== "resolved").length);
  setText("handover-alert-open-count", alerts.filter(item => item.status === "open").length);
  setText("handover-alert-escalated-count", alerts.filter(item => item.status === "escalated").length);
  setText("handover-alert-overdue-count", alerts.filter(item => item.status !== "resolved" && item.due_at && new Date(item.due_at).getTime() < Date.now()).length);
  renderAlerts(alerts);
}

function renderAlerts(alerts) {
  const container = document.getElementById("handover-alert-list");
  if (!container) return;
  container.replaceChildren();
  if (!alerts.length) {
    emptyMessage(container, "No open clinical alerts for today's assigned ward.");
    return;
  }
  alerts.forEach(alertRecord => {
    const row = document.createElement("article");
    row.className = `handover-alert-record ${alertRecord.severity === "high" ? "is-high" : alertRecord.severity === "medium" ? "is-medium" : ""}`;
    addText(row, "strong", "", `${alertRecord.severity.toUpperCase()} · ${alertRecord.status.toUpperCase()} · ${alertRecord.title}`);
    addText(row, "p", "", alertRecord.description || `Alert ID: ${alertRecord.id}`);
    if (alertRecord.due_at) addText(row, "p", "", `Due: ${new Date(alertRecord.due_at).toLocaleString()}`);
    if (alertRecord.created_by === profileContext.id && alertRecord.status === "open") {
      const reason = document.createElement("textarea");
      reason.rows = 2;
      reason.placeholder = "Escalation reason for Nursing Supervisor";
      const escalate = document.createElement("button");
      escalate.type = "button";
      escalate.className = "handover-secondary-button";
      escalate.textContent = "Escalate to Nursing Supervisor";
      escalate.addEventListener("click", async () => {
        if (!reason.value.trim()) {
          alert("Escalation reason likhna zaroori hai.");
          return;
        }
        const { error } = await supabase.from("nursing_handover_alerts").update({
          status: "escalated",
          escalation_reason: reason.value.trim(),
          escalated_by: profileContext.id,
        }).eq("id", alertRecord.id);
        if (error) throw error;
        const eventResult = await appendEvent(alertRecord.handover_id, "clinical_alert_escalated", "alert", alertRecord.id);
  if (eventResult.error) reportAuditFailure(eventResult.error);
        await loadDashboardSummary();
      });
      row.append(reason, escalate);
    }
    container.appendChild(row);
  });
}

function setupAlertCreation() {
  const panel = document.querySelector(".handover-alert-panel");
  if (!panel || document.getElementById("handover-create-alert-form")) return;
  const legacyEscalation = panel.querySelector(".handover-escalation-panel");
  if (legacyEscalation) legacyEscalation.hidden = true;
  const form = document.createElement("form");
  form.id = "handover-create-alert-form";
  form.className = "handover-escalation-panel";
  addText(form, "h4", "", "Create Patient Safety Alert");
  const title = document.createElement("input");
  title.required = true;
  title.placeholder = "Alert title";
  const description = document.createElement("textarea");
  description.required = true;
  description.rows = 2;
  description.placeholder = "Describe the verified concern and immediate action taken";
  const severity = document.createElement("select");
  ["critical","high","medium","low"].forEach(value => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value[0].toUpperCase() + value.slice(1);
    severity.appendChild(option);
  });
  const dueAt = document.createElement("input");
  dueAt.type = "datetime-local";
  dueAt.setAttribute("aria-label", "Alert due date and time (optional)");
  dueAt.placeholder = "Due date and time (optional)";
  const submit = document.createElement("button");
  submit.type = "submit";
  submit.className = "handover-primary-button";
  submit.textContent = "Create Alert";
  form.append(title, description, severity, dueAt, submit);
  [title, description, severity, dueAt].forEach(control => {
    control.style.display = "block";
    control.style.width = "100%";
    control.style.marginTop = "8px";
    control.style.padding = "10px";
    control.style.border = "1px solid #DCE9F7";
    control.style.borderRadius = "7px";
    control.style.font = "inherit";
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    let alertHandover = currentHandover;
    if (!alertHandover?.id && staffContext && dutyContext?.ward_id) {
      let lookup = supabase.from("nursing_handovers").select("id,status")
        .eq("hospital_id",profileContext.hospital_id)
        .eq("ward_id",dutyContext.ward_id)
        .eq("handover_date",today)
        .eq("outgoing_staff_id",staffContext.id)
        .neq("status","cancelled");
      lookup = dutyContext.shift_id ? lookup.eq("shift_id",dutyContext.shift_id) : lookup.is("shift_id",null);
      const { data: existing, error: lookupError } = await lookup.limit(1).maybeSingle();
      if (lookupError) throw lookupError;
      alertHandover = existing || await ensureDraftHandover();
    }
    if (!alertHandover?.id) throw new Error("Aaj ki scheduled duty ka handover record nahi mila.");
    let childId = null;
    if (selectedAdmission) {
      const { data, error } = await supabase.from("nursing_handover_patients")
        .select("id").eq("handover_id", alertHandover.id).eq("admission_id", selectedAdmission.id).maybeSingle();
      if (error) throw error;
      childId = data?.id || null;
    }
    const { data, error } = await supabase.from("nursing_handover_alerts").insert({
      handover_id: alertHandover.id,
      hospital_id: profileContext.hospital_id,
      handover_patient_id: childId,
      title: title.value.trim(),
      description: description.value.trim(),
      severity: severity.value,
      due_at: dueAt.value ? new Date(dueAt.value).toISOString() : null,
      created_by: profileContext.id
    }).select("id").single();
    if (error) throw error;
    const eventResult = await appendEvent(alertHandover.id, "clinical_alert_created", "alert", data.id, { severity: severity.value });
  if (eventResult.error) reportAuditFailure(eventResult.error);
    form.reset();
    await loadDashboardSummary();
    alert("Clinical alert created.");
  });
  panel.appendChild(form);
}

function setupSuperintendentHandoverView() {
  document.querySelector(".handover-app")?.classList.add("is-ns-view");
  const nav = document.querySelector(".handover-tabs");
  if (!nav) return;
  nav.replaceChildren();
  const definitions = [
    ["overview","Handover Overview"],
    ["ns-patient-status","Patient-wise Handover Status"],
    ["ns-ward-status","Ward Handover Status"],
    ["ns-pending-acks","Pending Acknowledgements"],
    ["history","Handover History"],
    ["ns-alerts","Critical Alerts & Escalations"]
  ];
  definitions.forEach(([view,label],index) => {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "handover-tab" + (index === 0 ? " is-active" : "");
    tab.dataset.view = view;
    tab.textContent = label;
    if (index === 0) tab.setAttribute("aria-current","page");
    tab.addEventListener("click",() => showViewByName(view));
    nav.appendChild(tab);
    tabs.push(tab);
    if (view === "overview" || view === "history") {
      const existing = panels.find(panel => panel.dataset.panel === view);
      if (existing) {
        existing.dataset.panel = view;
        existing.hidden = index !== 0;
        existing.classList.toggle("is-visible",index === 0);
        return;
      }
    }
    const panel = document.createElement("section");
    panel.className = "handover-view";
    panel.id = "handover-view-" + view;
    panel.dataset.panel = view;
    panel.hidden = true;
    const heading = document.createElement("div");
    heading.className = "handover-section-heading";
    const title = document.createElement("h2");
    title.textContent = label;
    heading.appendChild(title);
    panel.appendChild(heading);
    const body = document.createElement("section");
    body.className = "handover-panel";
    const container = document.createElement("div");
    container.id = view === "ns-patient-status" ? "handover-ward-patient-list"
      : view === "ns-ward-status" ? "handover-ward-progress"
      : view === "ns-pending-acks" ? "handover-ns-pending-list" : "handover-ns-alert-list";
    body.appendChild(container);
    panel.appendChild(body);
    document.querySelector(".handover-app").insertBefore(panel,document.querySelector("#handover-view-prepare"));
    panels.push(panel);
  });

  const patientPanel = document.getElementById("handover-view-patients");
  const patientContainer = document.getElementById("handover-ward-patient-list");
  const wardContainer = document.getElementById("handover-ward-progress");
  if (patientPanel) patientPanel.hidden = true;
  document.getElementById("handover-view-overview")?.querySelector(".handover-alert-panel")?.remove();
  const alertsPanel = document.createElement("section");
  alertsPanel.className = "handover-panel handover-alert-panel";
  const alertHeading = document.createElement("h3");
  alertHeading.textContent = "Critical Alerts & Escalations";
  alertsPanel.appendChild(alertHeading);
  const alertSummary = document.createElement("div");
  alertSummary.className = "handover-alert-summary";
  alertSummary.innerHTML = '<div><span>Open</span><strong id="handover-alert-open-count">—</strong></div><div><span>Escalated</span><strong id="handover-alert-escalated-count">—</strong></div><div><span>Overdue</span><strong id="handover-alert-overdue-count">—</strong></div>';
  alertsPanel.appendChild(alertSummary);
  const alertList = document.createElement("div");
  alertList.id = "handover-alert-list";
  alertList.className = "handover-alert-list";
  alertsPanel.appendChild(alertList);
  document.getElementById("handover-view-ns-alerts")?.querySelector(".handover-panel")?.replaceWith(alertsPanel);
  const statusIntro = document.createElement("p");
  statusIntro.className = "handover-muted";
  statusIntro.textContent = "View patient-wise handover records across all wards. This section is for monitoring only; receiving nursing staff are responsible for acknowledging each handover.";
  document.querySelectorAll("#handover-view-ns-patient-status,#handover-view-ns-ward-status,#handover-view-ns-pending-acks").forEach(panel => panel.querySelector(".handover-section-heading")?.appendChild(statusIntro.cloneNode(true)));
  const pending = document.getElementById("handover-ns-pending-list");
  if (pending) pending.textContent = "Loading pending acknowledgements…";
  if (patientContainer) document.querySelector("#handover-view-ns-patient-status .handover-panel")?.appendChild(patientContainer);
  if (wardContainer) document.querySelector("#handover-view-ns-ward-status .handover-panel")?.appendChild(wardContainer);
}

function showViewByName(viewName) {
  const target = panels.find(panel => panel.dataset.panel === viewName);
  if (!target) return;
  panels.forEach(panel => {
    const active = panel === target;
    panel.hidden = !active;
    panel.classList.toggle("is-visible",active);
  });
  tabs.forEach(tab => {
    const active = tab.dataset.view === viewName;
    tab.classList.toggle("is-active",active);
    if (active) tab.setAttribute("aria-current","page");
    else tab.removeAttribute("aria-current");
  });
}

function setupLeaderAlertView() {
  if (profileContext.role === "nursing_superintendent") {
    setupSuperintendentHandoverView();
    setText("handover-data-status","Hospital-wide handover monitoring · Read only.");
    setText("handover-today-ward","All wards");
    setText("handover-current-duty","Nursing Superintendent");
    document.querySelector("#handover-view-overview .handover-section-heading h2")?.replaceChildren(document.createTextNode("Handover Overview"));
    document.querySelectorAll("#handover-view-overview .handover-stat-card").forEach((card,index) => { card.hidden = index < 2; });
    const staffPrompt = document.querySelector("#handover-view-overview .handover-empty-state");
    if (staffPrompt) staffPrompt.hidden = true;
    loadLeaderMonitor().catch(showWorkflowError);
    loadLeaderAlerts().catch(showWorkflowError);
    loadHandoverHistory().catch(showWorkflowError);
    return;
  }
  const allowedViews = new Set(["overview","patients","history"]);
  tabs.forEach(tab => {
    const visible = allowedViews.has(tab.dataset.view);
    tab.hidden = !visible;
    tab.style.display = visible ? "" : "none";
  });
  panels.forEach(panel => {
    const visible = allowedViews.has(panel.dataset.panel);
    panel.hidden = !visible;
    if (!visible) panel.classList.remove("is-visible");
  });

  const heading = document.querySelector("#handover-view-overview .handover-section-heading h2");
  if (heading) heading.textContent = "Hospital Handover Monitoring";
  setText("handover-data-status", "Read-only monitoring across all wards in your hospital.");
  setText("handover-today-ward", "All wards");
  setText("handover-current-duty", "Nursing Superintendent");
  const cards = Array.from(document.querySelectorAll("#handover-view-overview .handover-stat-card"));
  cards.forEach((card,index) => { card.hidden = index === 0 || index === 1; });
  const empty = document.querySelector("#handover-view-overview .handover-empty-state");
  if (empty) empty.hidden = true;
  const oldEscalation = document.querySelector(".handover-alert-panel .handover-escalation-panel");
  if (oldEscalation) oldEscalation.hidden = true;

  const patientHeading = document.querySelector("#handover-view-patients .handover-section-heading h2");
  if (patientHeading) patientHeading.textContent = "Patient-wise & Ward-wise Handover";
  const patientIntro = document.querySelector("#handover-view-patients .handover-section-heading p");
  if (patientIntro) patientIntro.textContent = "Hospital-wide handover records and acknowledgement progress. View only.";
  const patientListHeading = document.querySelector("#handover-view-patients .handover-panel h3");
  if (patientListHeading) patientListHeading.textContent = "All Ward Handover Records";
  const notice = document.querySelector("#handover-view-history .handover-notice");
  if (notice) notice.textContent = "Hospital-wide history and audit trail. Records are read-only; no handover can be edited or acknowledged from this screen.";
  loadLeaderMonitor().catch(showWorkflowError);
  loadLeaderAlerts().catch(showWorkflowError);
  loadHandoverHistory().catch(showWorkflowError);
}

async function loadLeaderMonitor() {
  const { data: handovers, error } = await supabase.from("nursing_handovers")
    .select("id,handover_date,status,ward_id,created_at,ward:wards(ward_name)")
    .eq("hospital_id",profileContext.hospital_id)
    .order("created_at",{ascending:false}).limit(200);
  if (error) throw error;
  const records = handovers || [];
  const todayRecords = records.filter(item => item.handover_date === today);
  const ids = records.map(item => item.id);
  let patientRows = [], wardRows = [], acknowledgements = [];
  if (ids.length) {
    const [patientsResult, wardResult, ackResult] = await Promise.all([
      supabase.from("nursing_handover_patients")
        .select("id,handover_id,status,patient_snapshot,clinical_data").in("handover_id",ids),
      supabase.from("nursing_handover_ward")
        .select("handover_id,status,ward_data").in("handover_id",ids),
      supabase.from("nursing_handover_acknowledgements")
        .select("handover_id,scope_type,handover_patient_id,acknowledged_at").in("handover_id",ids)
    ]);
    if (patientsResult.error) throw patientsResult.error;
    if (wardResult.error) throw wardResult.error;
    if (ackResult.error) throw ackResult.error;
    patientRows = patientsResult.data || [];
    wardRows = wardResult.data || [];
    acknowledgements = ackResult.data || [];
  }
  const pendingHandovers = todayRecords.filter(item => ["submitted","partially_acknowledged"].includes(item.status)).length;
  const completedHandovers = todayRecords.filter(item => item.status === "completed").length;
  const patientPending = patientRows.filter(row => {
    const parent = records.find(item => item.id === row.handover_id);
    return parent?.handover_date === today && ["submitted","partially_acknowledged"].includes(parent.status) && !acknowledgements.some(a => a.handover_patient_id === row.id && a.acknowledged_at);
  }).length;
  const wardPending = wardRows.filter(row => {
    const parent = records.find(item => item.id === row.handover_id);
    return parent?.handover_date === today && ["submitted","partially_acknowledged"].includes(parent.status) && !acknowledgements.some(a => a.handover_id === row.handover_id && a.scope_type === "ward" && a.acknowledged_at);
  }).length;
  setText("handover-pending-count",pendingHandovers);
  const overview = document.getElementById("handover-view-overview");
  let summary = document.getElementById("handover-leader-summary");
  if (!summary) {
    summary = document.createElement("section");
    summary.id = "handover-leader-summary";
    summary.className = "handover-panel";
    const alertPanel = overview?.querySelector(".handover-alert-panel");
    overview?.insertBefore(summary,alertPanel || null);
  }
  summary.replaceChildren();
  addText(summary,"h3","","Hospital Handover Summary · Today");
  const grid = document.createElement("div");
  grid.className = "handover-stat-grid";
  [
    ["Today's handovers",todayRecords.length],
    ["Pending handovers",pendingHandovers],
    ["Completed handovers",completedHandovers],
    ["Pending patient / ward acknowledgements",patientPending + wardPending]
  ].forEach(([label,value]) => {
    const card = document.createElement("article");
    card.className = "handover-stat-card";
    addText(card,"span","",label);
    addText(card,"strong","",String(value));
    grid.appendChild(card);
  });
  summary.appendChild(grid);

  const patientContainer = document.getElementById("handover-ward-patient-list");
  const wardProgress = document.getElementById("handover-ward-progress");
  if (patientContainer) {
    patientContainer.replaceChildren();
    if (!records.length) emptyMessage(patientContainer,"No handover records have been submitted in this hospital yet.");
    records.forEach(record => {
      const ward = Array.isArray(record.ward) ? record.ward[0] : record.ward;
      const card = document.createElement("article");
      card.className = "handover-history-record";
      addText(card,"strong","",`${ward?.ward_name || "Ward"} · ${record.handover_date}`);
      addText(card,"p","",`Handover status: ${record.status.replaceAll("_"," ")} · Patient records: ${patientRows.filter(p => p.handover_id === record.id).length}`);
      const children = patientRows.filter(p => p.handover_id === record.id);
      children.forEach(patient => {
        const snapshot = patient.patient_snapshot || {};
        const patientName = [snapshot.patient_name,snapshot.patient_number,snapshot.bed_number].filter(Boolean).join(" · ") || "Patient details not recorded";
        const ack = acknowledgements.find(a => a.handover_patient_id === patient.id && a.acknowledged_at);
        const detail = document.createElement("details");
        const summaryLine = document.createElement("summary");
        summaryLine.textContent = `${patientName} · ${ack ? "Acknowledged" : "Pending acknowledgement"}`;
        const detailBody = document.createElement("div");
        addText(detailBody,"p","", `Patient handover status: ${patient.status || "Not specified"}`);
        const clinicalPre = document.createElement("pre");
        clinicalPre.textContent = JSON.stringify(patient.clinical_data || {},null,2);
        clinicalPre.style.whiteSpace = "pre-wrap";
        clinicalPre.style.overflowWrap = "anywhere";
        clinicalPre.style.maxWidth = "100%";
        detailBody.appendChild(clinicalPre);
        detail.append(summaryLine,detailBody);
        card.appendChild(detail);
      });
      const wardRow = wardRows.find(row => row.handover_id === record.id);
      if (wardRow) {
        const wardAck = acknowledgements.find(a => a.handover_id === record.id && a.scope_type === "ward" && a.acknowledged_at);
        addText(card,"p","",`Common ward handover: ${wardRow.status || "Recorded"} · ${wardAck ? "Acknowledged" : "Pending acknowledgement"}`);
        const wardDetail = document.createElement("details");
        const wardSummary = document.createElement("summary");
        wardSummary.textContent = "View common ward handover details";
        const wardBody = document.createElement("pre");
        wardBody.textContent = JSON.stringify(wardRow.ward_data || {},null,2);
        wardBody.style.whiteSpace = "pre-wrap";
        wardBody.style.overflowWrap = "anywhere";
        wardBody.style.maxWidth = "100%";
        wardDetail.append(wardSummary,wardBody);
        card.appendChild(wardDetail);
      } else {
        addText(card,"p","", "Common ward handover: Not recorded");
      }
      patientContainer.appendChild(card);
    });
  }
  if (wardProgress) {
    wardProgress.replaceChildren();
    if (!wardRows.length) emptyMessage(wardProgress,"No common ward handover records found.");
    wardRows.forEach(row => {
      const parent = records.find(item => item.id === row.handover_id);
      const ward = Array.isArray(parent?.ward) ? parent.ward[0] : parent?.ward;
      const ack = acknowledgements.find(item => item.handover_id === row.handover_id && item.scope_type === "ward" && item.acknowledged_at);
      const card = document.createElement("article");
      card.className = "handover-history-record";
      addText(card,"strong","",`${ward?.ward_name || "Ward"} · ${parent?.handover_date || "Date unavailable"}`);
      addText(card,"p","",`Ward handover: ${row.status || "Recorded"} · ${ack ? "Acknowledged" : "Pending acknowledgement"}`);
      wardProgress.appendChild(card);
    });
  }
  const pendingList = document.getElementById("handover-ns-pending-list");
  if (pendingList) {
    pendingList.replaceChildren();
    const pendingPatientRows = patientRows.filter(row => {
      const parent = records.find(item => item.id === row.handover_id);
      return ["submitted","partially_acknowledged"].includes(parent?.status) &&
        !acknowledgements.some(item => item.handover_patient_id === row.id && item.acknowledged_at);
    });
    const pendingWardRows = wardRows.filter(row => {
      const parent = records.find(item => item.id === row.handover_id);
      return ["submitted","partially_acknowledged"].includes(parent?.status) &&
        !acknowledgements.some(item => item.handover_id === row.handover_id && item.scope_type === "ward" && item.acknowledged_at);
    });
    if (!pendingPatientRows.length && !pendingWardRows.length) emptyMessage(pendingList,"No pending patient-wise or ward acknowledgements.");
    pendingPatientRows.forEach(row => {
      const parent = records.find(item => item.id === row.handover_id);
      const snapshot = row.patient_snapshot || {};
      const card = document.createElement("article");
      card.className = "handover-history-record";
      addText(card,"strong","",[snapshot.patient_name,snapshot.patient_number,snapshot.bed_number].filter(Boolean).join(" · ") || "Patient details unavailable");
      addText(card,"p","",`Patient acknowledgement pending · ${parent?.ward?.ward_name || "Ward"} · ${parent?.handover_date || ""}`);
      pendingList.appendChild(card);
    });
    pendingWardRows.forEach(row => {
      const parent = records.find(item => item.id === row.handover_id);
      const card = document.createElement("article");
      card.className = "handover-history-record";
      addText(card,"strong","","Common ward handover acknowledgement pending");
      addText(card,"p","",`${parent?.ward?.ward_name || "Ward"} · ${parent?.handover_date || ""}`);
      pendingList.appendChild(card);
    });
  }
}

async function loadLeaderAlerts() {
  const container = document.getElementById("handover-alert-list");
  if (!container) return;
  const { data: alerts, error } = await supabase.from("nursing_handover_alerts")
    .select("id,handover_id,title,description,severity,status,created_at,due_at,escalation_reason")
    .eq("hospital_id", profileContext.hospital_id)
    .neq("status","resolved")
    .order("created_at",{ascending:false}).limit(200);
  if (error) throw error;
  const rows = alerts || [];
  setText("handover-critical-count", rows.filter(item => item.severity === "critical").length);
  setText("handover-alert-open-count", rows.filter(item => item.status === "open").length);
  setText("handover-alert-escalated-count", rows.filter(item => item.status === "escalated").length);
  setText("handover-alert-overdue-count", rows.filter(item => item.due_at && new Date(item.due_at).getTime() < Date.now()).length);
  container.replaceChildren();
  if (!rows.length) emptyMessage(container,"No unresolved nursing alerts for this hospital.");
  rows.forEach(record => {
    const card = document.createElement("article");
    card.className = `handover-alert-record ${record.severity === "high" ? "is-high" : record.severity === "medium" ? "is-medium" : ""}`;
    addText(card,"strong","",`${record.severity.toUpperCase()} · ${record.status.toUpperCase()} · ${record.title}`);
    addText(card,"p","",record.description);
    if (record.due_at) addText(card,"p","",`Due: ${new Date(record.due_at).toLocaleString()}`);
    if (record.escalation_reason) addText(card,"p","",`Escalation: ${record.escalation_reason}`);
    const actions = document.createElement("div");
    actions.className = "handover-action-row";
    const acknowledge = document.createElement("button");
    acknowledge.type = "button";
    acknowledge.className = "handover-secondary-button";
    acknowledge.textContent = "Acknowledge Alert";
    acknowledge.hidden = record.status !== "open";
    acknowledge.addEventListener("click",() => updateLeaderAlert(record,"acknowledged").catch(showWorkflowError));
    if (record.status === "open" && profileContext.role !== "nursing_superintendent") actions.appendChild(acknowledge);
    else addText(actions,"span","handover-status-label status-pending",record.status.replaceAll("_"," "));
    if (profileContext.role === "nursing_supervisor" && record.status !== "escalated") {
      const reason = document.createElement("textarea");
      reason.rows = 2;
      reason.placeholder = "Reason for escalation to Nursing Superintendent";
      const escalate = document.createElement("button");
      escalate.type = "button";
      escalate.className = "handover-secondary-button";
      escalate.textContent = "Escalate to Nursing Superintendent";
      escalate.addEventListener("click",() => {
        if (!reason.value.trim()) {
          alert("Escalation reason likhna zaroori hai.");
          return;
        }
        updateLeaderAlert(record,"escalated",reason.value.trim()).catch(showWorkflowError);
      });
      actions.append(reason,escalate);
    }
    if (profileContext.role === "deputy_superintendent") {
      const resolve = document.createElement("button");
      resolve.type = "button";
      resolve.className = "handover-primary-button";
      resolve.textContent = "Mark Resolved";
      resolve.addEventListener("click",() => updateLeaderAlert(record,"resolved").catch(showWorkflowError));
      actions.appendChild(resolve);
    }
    card.appendChild(actions);
    container.appendChild(card);
  });
  const auditPanel = document.getElementById("handover-leader-alert-audit");
  if (auditPanel) auditPanel.remove();
  if (rows.length) {
    const audit = document.createElement("section");
    audit.id = "handover-leader-alert-audit";
    audit.className = "handover-panel";
    addText(audit,"h3","","Alert Audit Trail");
    const { data: events, error: eventError } = await supabase.from("nursing_handover_events")
      .select("id,event_type,created_at,event_data,target_id")
      .in("handover_id",rows.map(item => item.handover_id))
      .eq("scope_type","alert").order("created_at",{ascending:false}).limit(300);
    if (eventError) throw eventError;
    (events || []).forEach(event => {
      addText(audit,"p","handover-helper-text",`${event.event_type.replaceAll("_"," ")} · ${new Date(event.created_at).toLocaleString()}${event.event_data?.message ? " · "+event.event_data.message : ""}`);
    });
    document.getElementById("handover-view-overview")?.appendChild(audit);
  }
}

async function updateLeaderAlert(record,nextStatus,reason = "") {
  const changes = { status: nextStatus };
  if (nextStatus === "acknowledged") {
    changes.acknowledged_by = profileContext.id;
  } else if (nextStatus === "escalated") {
    changes.escalated_by = profileContext.id;
    changes.escalation_reason = reason;
  } else if (nextStatus === "resolved") {
    changes.resolved_by = profileContext.id;
  }
  const { error } = await supabase.from("nursing_handover_alerts").update(changes).eq("id",record.id);
  if (error) throw error;
  const eventType = nextStatus === "acknowledged" ? "clinical_alert_acknowledged" : nextStatus === "escalated" ? "clinical_alert_escalated" : "clinical_alert_resolved";
  const eventResult = await appendEvent(record.handover_id,eventType,"alert",record.id,reason ? {message:reason} : {});
  if (eventResult.error) reportAuditFailure(eventResult.error);
  await loadLeaderAlerts();
}

function configureHandoverNavigation(profile) {
  const name = document.getElementById("admin-name");
  const role = document.getElementById("admin-role");
  if (name) name.textContent = profile?.full_name || "User";
  const roleLabels = {
    staff_nurse: "Staff Nurse",
    nursing_supervisor: "Nursing Supervisor",
    deputy_superintendent: "Deputy Nursing Superintendent",
    nursing_superintendent: "Nursing Superintendent"
  };
  if (role) role.textContent = roleLabels[profile?.role] || "Verifying access";

  const nav = document.getElementById("handover-sidebar-nav");
  if (!nav) return;
  const roleKey = profile?.role;
  if (roleKey === "staff_nurse") {
    ["handover-staff-nav", "handover-departments-nav"].forEach(id => {
      const link = document.getElementById(id);
      if (link) link.hidden = true;
    });
    const profileLink = document.getElementById("handover-profile-nav");
    if (profileLink) profileLink.hidden = false;
    const roster = document.getElementById("handover-roster-nav");
    if (roster) roster.textContent = "Duty Roster";
  } else if (["nursing_supervisor", "deputy_superintendent", "nursing_superintendent"].includes(roleKey)) {
    const profileLink = document.getElementById("handover-profile-nav");
    if (profileLink) profileLink.hidden = true;
    ["handover-staff-nav", "handover-departments-nav", "handover-roster-nav"].forEach(id => {
      const link = document.getElementById(id);
      if (link) link.hidden = true;
    });
  }
}

function setupHandoverShell() {
  const sidebar = document.querySelector(".sidebar");
  const toggle = document.querySelector(".sidebar-toggle");
  const logoutButton = document.getElementById("logout-button");

  if (sidebar && toggle) {
    toggle.addEventListener("click", () => {
      const isOpen = sidebar.classList.toggle("mobile-open");
      toggle.setAttribute("aria-expanded", String(isOpen));
      toggle.textContent = isOpen ? "✕ Close Menu" : "☰ Menu";
    });
    sidebar.querySelectorAll(".sidebar-nav a").forEach(link => {
      link.addEventListener("click", () => {
        if (window.matchMedia("(max-width: 650px)").matches) {
          sidebar.classList.remove("mobile-open");
          toggle.setAttribute("aria-expanded", "false");
          toggle.textContent = "☰ Menu";
        }
      });
    });
  }

  logoutButton?.addEventListener("click", async () => {
    logoutButton.disabled = true;
    logoutButton.textContent = "Signing out...";
    try {
      await logout();
      window.location.replace("login.html");
    } catch (error) {
      console.error("Handover logout error:", error);
      logoutButton.disabled = false;
      logoutButton.textContent = "Sign Out";
    }
  });
}

async function loadNurseWardContext() {
  const session = await getSession();
  if (!session) {
    window.location.replace("login.html");
    return;
  }
  profileContext = await getProfile();
  configureHandoverNavigation(profileContext);
  if (!profileContext || !profileContext.hospital_id) {
    setText("handover-data-status", "Your authorized hospital profile could not be loaded.");
    return;
  }
  if (["nursing_supervisor","deputy_superintendent","nursing_superintendent"].includes(profileContext.role)) {
    setupLeaderAlertView();
    return;
  }
  if (profileContext.role !== "staff_nurse") {
    setText("handover-data-status", "Nursing Handover is available to Staff Nurses and designated nursing leaders only.");
    return;
  }
  const { data: staff, error: staffError } = await supabase.from("nursing_staff")
    .select("id,full_name,ward_id,employment_status")
    .eq("hospital_id", profileContext.hospital_id).eq("user_id", profileContext.id).maybeSingle();
  if (staffError) throw staffError;
  if (!staff || staff.employment_status !== "active") {
    setText("handover-today-ward", "Not assigned");
    setText("handover-current-duty", "Active staff profile required");
    setText("handover-data-status", "Your active nursing staff profile is not linked to this login.");
    return;
  }
  staffContext = staff;
  const { data: duty, error: dutyError } = await supabase.from("duty_rosters")
    .select("id,ward_id,shift_id,duty_date,status")
    .eq("hospital_id", profileContext.hospital_id).eq("staff_id", staff.id).eq("duty_date", today).maybeSingle();
  if (dutyError) throw dutyError;
  dutyContext = duty;
  const wardId = duty?.ward_id || staff.ward_id || null;
  let wardName = "Not assigned";
  if (wardId) {
    const { data: ward, error: wardError } = await supabase.from("wards")
      .select("id,ward_name").eq("hospital_id", profileContext.hospital_id).eq("id", wardId).maybeSingle();
    if (wardError) throw wardError;
    wardName = ward?.ward_name || "Ward unavailable";
  }
  let shiftLabel = duty ? "Duty assigned" : "No duty assigned today";
  if (duty?.shift_id) {
    const { data: shift, error: shiftError } = await supabase.from("shifts")
      .select("shift_name,start_time,end_time").eq("hospital_id", profileContext.hospital_id).eq("id", duty.shift_id).maybeSingle();
    if (shiftError) throw shiftError;
    if (shift) shiftLabel = `${shift.shift_name}${shift.start_time && shift.end_time ? ` · ${shift.start_time.slice(0,5)}–${shift.end_time.slice(0,5)}` : ""}`;
  }
  setText("handover-today-ward", wardName);
  setText("handover-current-duty", shiftLabel);
  setText("handover-data-status", duty?.status === "scheduled"
    ? "Your current ward and duty are connected from the existing roster."
    : "No scheduled duty roster entry was found for today.");
  const activeWardId = duty?.status === "scheduled" ? duty.ward_id : null;
  setNotice(document.getElementById("handover-assignment-notice"), activeWardId
    ? `Today's scheduled duty ward: ${wardName}. Only active admissions in this assigned ward are shown.`
    : "No scheduled duty ward found for today. Patient admissions are not displayed.");
  prepareClinicalFields();
  setupAlertCreation();
  await loadAssignedWardAdmissions(profileContext.hospital_id, activeWardId, duty);
  await loadDashboardSummary();
}

async function loadPatientDraft() {
  if (!selectedAdmission || !staffContext || !dutyContext?.ward_id || dutyContext.status !== "scheduled") return;
  if (!currentHandover?.id) {
    let lookup = supabase.from("nursing_handovers").select("id,status")
      .eq("hospital_id",profileContext.hospital_id)
      .eq("ward_id",dutyContext.ward_id)
      .eq("handover_date",today)
      .eq("outgoing_staff_id",staffContext.id)
      .eq("status","draft");
    lookup = dutyContext.shift_id ? lookup.eq("shift_id",dutyContext.shift_id) : lookup.is("shift_id",null);
    const { data: draft, error: draftError } = await lookup.limit(1).maybeSingle();
    if (draftError) throw draftError;
    currentHandover = draft || null;
  }
  if (!currentHandover?.id) return;
  const { data, error } = await supabase.from("nursing_handover_patients")
    .select("clinical_data")
    .eq("handover_id", currentHandover.id)
    .eq("admission_id", selectedAdmission.id)
    .maybeSingle();
  if (error) throw error;
  const values = data?.clinical_data || {};
  fillSectionData("Vitals & Nursing Assessment", values.vitals_assessment || {});
  fillSectionData("SBAR Handover", values.sbar || {});
  fillSectionData("Medication Handover", values.medication || {});
  updateMedicineCatalogInfo();
  fillSectionData("IV Fluids & Infusions", values.iv_fluids || {});
  fillSectionData("Blood Transfusion", values.transfusion || {});
  fillSectionData("Lines, Tubes & Drains", values.lines_tubes_drains || {});
  fillSectionData("Patient Safety, Investigations & Events", values.patient_safety || {});
  fillSectionData("Pending Nursing Tasks", values.pending_tasks || {});
}

document.addEventListener("click", event => {
  const button = event.target.closest("[data-select-admission]");
  if (!button) return;
  const admission = admissionsById.get(String(button.dataset.selectAdmission));
  if (!admission) return;
  selectedAdmission = admission;
  clearPatientFields();
  renderAdmissions(Array.from(admissionsById.values()));
  loadPatientDraft().catch(showWorkflowError);
});

tabs.forEach(tab => tab.addEventListener("click", () => showHandoverView(tab.dataset.view)));
document.querySelectorAll("[data-open-view]").forEach(button => button.addEventListener("click", () => showHandoverView(button.dataset.openView)));

setupHandoverShell();
showHandoverView("overview");
loadNurseWardContext().catch(showWorkflowError);


// Refresh patient-specific due timers while this page is open.
setInterval(refreshDueCountdowns, 1000);
refreshDueCountdowns();
