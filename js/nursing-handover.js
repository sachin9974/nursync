import { supabase } from "./supabase.js";
import { getSession, getProfile } from "./auth.js";

const tabs = Array.from(document.querySelectorAll(".handover-tab[data-view]"));
const panels = Array.from(document.querySelectorAll(".handover-view[data-panel]"));

function showHandoverView(viewName) {
  const target = panels.find(panel => panel.dataset.panel === viewName);
  if (!target) return;

  panels.forEach(panel => {
    const active = panel === target;
    panel.hidden = !active;
    panel.classList.toggle("is-visible", active);
  });

  document.addEventListener("click", event => {
  const button = event.target.closest("[data-select-admission]");
  if (!button) return;
  const admissionId = button.dataset.selectAdmission;
  const patientCard = button.closest(".handover-patient-card");
  const patientName = patientCard?.querySelector("strong")?.textContent || "Selected patient";
  const patientDetails = patientCard?.querySelector("p")?.textContent || "";
  const patientStatus = patientCard?.querySelector(".handover-patient-status")?.textContent || "";
  selectedAdmission = {
    id: admissionId,
    patient: { full_name: patientName },
    bed_number: patientDetails,
    status: patientStatus
  };
  document.querySelectorAll("[data-select-admission]").forEach(item => {
    const selected = item.dataset.selectAdmission === admissionId;
    item.textContent = selected ? "Selected" : "Select patient";
    item.setAttribute("aria-pressed", String(selected));
    item.closest(".handover-patient-card")?.classList.toggle("is-selected", selected);
  });
  const target = document.getElementById("handover-selected-patient");
  if (target) {
    target.className = "handover-selected-patient-details";
    target.textContent = [patientName, patientDetails, patientStatus].filter(Boolean).join(" · ");
  }
});

tabs.forEach(tab => {
    const active = tab.dataset.view === viewName;
    tab.classList.toggle("is-active", active);
    if (active) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  });
}

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function setText(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function showLoadError(message) {
  const status = document.getElementById("handover-data-status");
  if (!status) return;
  status.textContent = message;
  status.classList.add("is-error");
  ["handover-prepare-patient-list", "handover-ward-patient-list"].forEach(id => {
    const container = document.getElementById(id);
    if (!container) return;
    const errorText = document.createElement("p");
    errorText.className = "handover-empty-inline handover-data-error";
    errorText.textContent = "Patient list could not be loaded. Please refresh or contact your nursing administrator.";
    container.replaceChildren(errorText);
  });
}

let selectedAdmission = null;

function renderSelectedPatient() {
  const target = document.getElementById("handover-selected-patient");
  if (!target) return;
  if (!selectedAdmission) {
    target.className = "handover-empty-inline";
    target.textContent = "Select a patient above to view their handover context.";
    return;
  }
  const patient = Array.isArray(selectedAdmission.patient)
    ? selectedAdmission.patient[0]
    : selectedAdmission.patient;
  const details = [
    patient?.patient_number ? `Patient ID: ${patient.patient_number}` : "",
    selectedAdmission.bed_number ? `Bed: ${selectedAdmission.bed_number}` : "",
    patient?.gender || ""
  ].filter(Boolean);
  target.className = "handover-selected-patient-details";
  target.textContent = [patient?.full_name || "Patient name unavailable", ...details].join(" · ");
}

function renderAdmissions(admissions) {
  const containers = [
    document.getElementById("handover-prepare-patient-list"),
    document.getElementById("handover-ward-patient-list")
  ].filter(Boolean);

  containers.forEach(container => {
    container.replaceChildren();

    if (!admissions.length) {
      const empty = document.createElement("p");
      empty.className = "handover-empty-inline";
      empty.textContent = "No active patient admissions are assigned to your duty ward today.";
      container.appendChild(empty);
      return;
    }

    admissions.forEach(admission => {
      const patient = Array.isArray(admission.patient)
        ? admission.patient[0]
        : admission.patient;

      const card = document.createElement("article");
      card.className = "handover-patient-card";

      const heading = document.createElement("strong");
      heading.textContent = patient?.full_name || "Patient name unavailable";

      const details = document.createElement("p");
      const detailParts = [
        patient?.patient_number ? `Patient ID: ${patient.patient_number}` : "",
        admission.bed_number ? `Bed: ${admission.bed_number}` : "",
        patient?.gender || ""
      ].filter(Boolean);
      details.textContent = detailParts.join(" · ") || "Admission details";

      const admissionStatus = document.createElement("span");
      admissionStatus.className = "handover-patient-status";
      admissionStatus.textContent = admission.status || "Admitted";

      const selectButton = document.createElement("button");
      selectButton.type = "button";
      selectButton.className = "handover-select-patient";
      selectButton.dataset.selectAdmission = admission.id;
      selectButton.textContent = selectedAdmission?.id === admission.id ? "Selected" : "Select patient";
      selectButton.setAttribute("aria-pressed", String(selectedAdmission?.id === admission.id));

      card.classList.toggle("is-selected", selectedAdmission?.id === admission.id);
      card.append(heading, details, admissionStatus, selectButton);
      container.appendChild(card);
    });
  });
  renderSelectedPatient();
}

async function loadAssignedWardAdmissions(hospitalId, wardId, duty) {
  if (!duty || duty.status !== "scheduled" || !wardId || duty.ward_id !== wardId) {
    renderAdmissions([]);
    return [];
  }

  const { data, error } = await supabase
    .from("admissions")
    .select("id, ward_id, bed_number, admission_date, status, patient:patients!admissions_patient_hospital_fkey(patient_number, full_name, gender)")
    .eq("hospital_id", hospitalId)
    .eq("ward_id", wardId)
    .is("discharge_date", null)
    .order("bed_number");

  if (error) throw error;

  const admissions = data || [];
  renderAdmissions(admissions);
  return admissions;
}

async function loadNurseWardContext() {
  const session = await getSession();
  if (!session) {
    window.location.replace("login.html");
    return;
  }

  const profile = await getProfile();
  if (!profile || profile.role !== "staff_nurse" || !profile.hospital_id) {
    showLoadError("Nursing Handover is available to authorized Staff Nurse accounts only.");
    return;
  }

  const { data: staff, error: staffError } = await supabase
    .from("nursing_staff")
    .select("id, full_name, ward_id, employment_status")
    .eq("hospital_id", profile.hospital_id)
    .eq("user_id", profile.id)
    .maybeSingle();

  if (staffError) throw staffError;
  if (!staff) {
    setText("handover-today-ward", "Not assigned");
    setText("handover-current-duty", "Staff profile not linked");
    setText("handover-data-status", "Your nursing staff profile is not linked to this login.");
    return;
  }

  const today = localDateString();
  const { data: duty, error: dutyError } = await supabase
    .from("duty_rosters")
    .select("id, ward_id, shift_id, duty_date, status")
    .eq("hospital_id", profile.hospital_id)
    .eq("staff_id", staff.id)
    .eq("duty_date", today)
    .maybeSingle();

  if (dutyError) throw dutyError;

  const wardId = duty?.ward_id || staff.ward_id || null;
  let wardName = "Not assigned";

  if (wardId) {
    const { data: ward, error: wardError } = await supabase
      .from("wards")
      .select("id, ward_name")
      .eq("hospital_id", profile.hospital_id)
      .eq("id", wardId)
      .maybeSingle();

    if (wardError) throw wardError;
    wardName = ward?.ward_name || "Ward unavailable";
  }

  let shiftLabel = duty ? "Duty assigned" : "No duty assigned today";
  if (duty?.shift_id) {
    const { data: shift, error: shiftError } = await supabase
      .from("shifts")
      .select("shift_name, start_time, end_time")
      .eq("hospital_id", profile.hospital_id)
      .eq("id", duty.shift_id)
      .maybeSingle();

    if (shiftError) throw shiftError;
    if (shift) {
      const start = shift.start_time ? shift.start_time.slice(0, 5) : "";
      const end = shift.end_time ? shift.end_time.slice(0, 5) : "";
      shiftLabel = `${shift.shift_name}${start && end ? ` · ${start}–${end}` : ""}`;
    }
  }

  setText("handover-today-ward", wardName);
  setText("handover-current-duty", shiftLabel);
  setText(
    "handover-data-status",
    duty
      ? "Your current ward and duty are connected from the existing roster."
      : "Your staff profile is connected. No duty roster entry was found for today."
  );

  const prepareNotice = document.getElementById("handover-assignment-notice");
  const activeDutyWardId = duty?.status === "scheduled" ? duty.ward_id : null;

  if (prepareNotice) {
    prepareNotice.textContent = activeDutyWardId
      ? `Today's scheduled duty ward: ${wardName}. Only active admissions in this assigned ward are shown.`
      : "No scheduled duty ward found for today. Patient admissions are not displayed.";
  }

  await loadAssignedWardAdmissions(profile.hospital_id, activeDutyWardId, duty);
}

tabs.forEach(tab => {
  tab.addEventListener("click", () => showHandoverView(tab.dataset.view));
});

document.querySelectorAll("[data-open-view]").forEach(button => {
  button.addEventListener("click", () => showHandoverView(button.dataset.openView));
});

showHandoverView("overview");
loadNurseWardContext().catch(error => {
  console.error("Nursing Handover context loading failed:", error);
  showLoadError("Unable to load your authorized ward and duty details. Please refresh or contact your nursing administrator.");
});
