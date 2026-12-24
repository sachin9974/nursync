import { setupSharedNavigation } from "./components/shared-navigation.js?v=20261224-menu-stability-2";
setupSharedNavigation();

import { supabase } from "./core/supabase.js";
import { getPatientDirectory, getAdmissionWorkspace, registerPatient, admitPatient, getPatientPurgePreview, purgeHospitalPatientData, deletePatientRecord } from "./application/use-cases/patient-workflows.js?v=20261224-single-patient-delete-1";
import { getSession, getProfile, logout } from "./core/auth.js";
import { applyRoleSidebar } from "./role-sidebar.js?v=20261224-menu-stability-2";

const adminName = document.getElementById("admin-name");
const adminRole = document.getElementById("admin-role");
const logoutButton = document.getElementById("logout-button");

const patientForm = document.getElementById("patient-form");
const patientName = document.getElementById("patient-name");
const patientDob = document.getElementById("patient-dob");
const patientGender = document.getElementById("patient-gender");
const saveButton = document.getElementById("save-patient-button");
const formMessage = document.getElementById("patient-form-message");

const patientCount = document.getElementById("patient-count");
const patientSearch = document.getElementById("patient-search");
const patientTableBody = document.getElementById("patient-table-body");

const loadingMessage = document.getElementById("patient-loading");
const emptyMessage = document.getElementById("patient-empty");
const errorMessage = document.getElementById("patient-error");
const admissionForm = document.getElementById("admission-form");
const admissionPatient = document.getElementById("admission-patient");
const admissionWard = document.getElementById("admission-ward");
const admissionDepartmentDisplay = document.getElementById("admission-department-display");
const admissionBed = document.getElementById("admission-bed");
const admissionDate = document.getElementById("admission-date");
const admissionType = document.getElementById("admission-type");
const admissionDiagnosis = document.getElementById("admission-diagnosis");
const admissionComplaints = document.getElementById("admission-complaints");
const admissionReferredBy = document.getElementById("admission-referred-by");
const admissionTreatingDoctor = document.getElementById("admission-treating-doctor");
const admissionAttendantName = document.getElementById("admission-attendant-name");
const admissionAttendantRelationship = document.getElementById("admission-attendant-relationship");
const admissionAttendantMobile = document.getElementById("admission-attendant-mobile");
const admissionPaymentCategory = document.getElementById("admission-payment-category");
const admissionInsurerGroup = document.getElementById("admission-insurer-group");
const admissionInsurer = document.getElementById("admission-insurer");
const admissionConsent = document.getElementById("admission-consent");
const admissionAttendantDeclaration = document.getElementById("admission-attendant-declaration");
const saveAdmissionButton = document.getElementById("save-admission-button");
const admissionFormMessage = document.getElementById("admission-form-message");
const admissionTableBody = document.getElementById("admission-table-body");
const admissionLoading = document.getElementById("admission-loading");
const admissionEmpty = document.getElementById("admission-empty");
const admissionError = document.getElementById("admission-error");


const patientPurgeOpen = document.getElementById("patient-purge-open");
const patientPurgeDialog = document.getElementById("patient-purge-dialog");
const patientPurgeForm = document.getElementById("patient-purge-form");
const patientPurgePreview = document.getElementById("patient-purge-preview");
const patientPurgeHospitalName = document.getElementById("patient-purge-hospital-name");
const patientPurgePhrase = document.getElementById("patient-purge-phrase");
const patientPurgeMessage = document.getElementById("patient-purge-message");
const patientPurgeConfirm = document.getElementById("patient-purge-confirm");
let patientPurgeSnapshot = null;

let currentProfile = null;
let allPatients = [];
let allDepartments = [];
let allWards = [];
let allBeds = [];
let activeAdmissions = [];

// Start access verification before any optional page initialization can block it.
adminRole.textContent = "Starting access verification...";
window.addEventListener("error", event => {
  if (!currentProfile && adminRole && /verif|checking|starting/i.test(adminRole.textContent)) {
    loadingMessage.hidden = true;
    adminRole.textContent = "Page initialization failed";
    errorMessage.textContent = "Patient Admission could not finish loading. Refresh the page; if this continues, share this message with support.";
    errorMessage.hidden = false;
    console.error("Patient page startup error:", event.error || event.message);
  }
});
window.addEventListener("unhandledrejection", event => {
  if (!currentProfile && adminRole && /verif|checking|starting/i.test(adminRole.textContent)) {
    loadingMessage.hidden = true;
    adminRole.textContent = "Access verification failed";
    errorMessage.textContent = "Patient Admission could not verify your session. Refresh the page and sign in again.";
    errorMessage.hidden = false;
    console.error("Patient page startup rejection:", event.reason);
  }
});
protectPatientsPage();

function todayString() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

patientDob.max = todayString();

function generatePatientNumber() {
  const date = todayString().replaceAll("-", "");
  const randomValues = crypto.getRandomValues(new Uint32Array(2));
  const randomPart = Array.from(
    randomValues,
    value => value.toString(36).toUpperCase()
  ).join("").slice(0, 8);

  return `NS-${date}-${randomPart}`;
}


function generateAdmissionNumber(admissionDateValue) {
  const datePart = String(admissionDateValue || todayString()).slice(0, 10).replaceAll("-", "");
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const randomPart = Array.from(bytes, byte => alphabet[byte % alphabet.length]).join("");
  return `ADM-${datePart}-${randomPart}`;
}

function showFormMessage(message, type) {
  formMessage.textContent = message;
  formMessage.className = `form-message ${type}`;
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-IN");
}

function formatTimestamp(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-IN");
}


function showAdmissionMessage(message, type) {
  admissionFormMessage.textContent = message;
  admissionFormMessage.className = `form-message ${type}`;
}

function localDateTimeValue() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function populateAdmissionOptions() {
  const currentPatient = admissionPatient.value;
  const admittedPatientIds = new Set(activeAdmissions.map(item => item.patient_id));
  admissionPatient.replaceChildren(new Option("Select patient", ""));
  allPatients
    .filter(patient => !admittedPatientIds.has(patient.id))
    .forEach(patient => admissionPatient.add(new Option(
      `${patient.full_name} — ${patient.patient_number}`, patient.id
    )));
  if ([...admissionPatient.options].some(option => option.value === currentPatient)) {
    admissionPatient.value = currentPatient;
  }

  const currentWard = admissionWard.value;
  admissionWard.replaceChildren(new Option("Select ward", ""));
  allWards.forEach(ward => admissionWard.add(new Option(ward.ward_name, ward.id)));
  if ([...admissionWard.options].some(option => option.value === currentWard)) {
    admissionWard.value = currentWard;
  }
  updateAdmissionDepartment();
  populateBedOptions();
}

function updateAdmissionDepartment() {
  const ward = allWards.find(item => item.id === admissionWard.value);
  const departmentName = ward?.departments?.name || allDepartments.find(item => item.id === ward?.department_id)?.name || "Department not assigned";
  if (admissionDepartmentDisplay) admissionDepartmentDisplay.textContent = ward ? departmentName : "Select a ward to view its department";
}

function bedOptionValue(bed) {
  return `${bed.room_name} — ${bed.bed_name}`;
}

function populateBedOptions() {
  const wardId = admissionWard.value;
  const currentBed = admissionBed.value;
  const occupied = new Set(activeAdmissions
    .filter(item => item.ward_id === wardId && item.bed_number)
    .map(item => item.bed_number.trim().toLowerCase()));
  const occupiedBedIds = new Set(activeAdmissions.filter(item => item.bed_id).map(item => item.bed_id));
  const availableBeds = allBeds.filter(bed =>
    bed.ward_id === wardId &&
    !occupiedBedIds.has(bed.id) &&
    !occupied.has(bedOptionValue(bed).trim().toLowerCase()) &&
    !occupied.has(bed.bed_name.trim().toLowerCase())
  );

  admissionBed.replaceChildren(new Option(
    availableBeds.length ? "Select available bed" : "No available bed — assign without bed",
    ""
  ));
  availableBeds.forEach(bed => {
    const label = `${bedOptionValue(bed)}${bed.bed_type ? ` (${bed.bed_type})` : ""}`;
    admissionBed.add(new Option(label, bed.id));
  });
  if ([...admissionBed.options].some(option => option.value === currentBed)) {
    admissionBed.value = currentBed;
  }
}

async function loadAdmissionOptions() {
  const workspace = await getAdmissionWorkspace({ supabase, profile: currentProfile });
  allDepartments = workspace.departments || [];
  allWards = workspace.wards;
  const activeWardIds = new Set(allWards.map(ward => ward.id));
  allBeds = workspace.beds.map(bed => ({
    ...bed,
    ward_id: bed.nursing_rooms?.ward_id,
    room_name: bed.nursing_rooms?.name || "Room"
  })).filter(bed => bed.ward_id && activeWardIds.has(bed.ward_id));
  activeAdmissions = workspace.admissions;
  populateAdmissionOptions();
  renderAdmissions();
}

function renderAdmissions() {
  admissionTableBody.replaceChildren();
  admissionEmpty.hidden = activeAdmissions.length !== 0;
  activeAdmissions.forEach(item => {
    const row = document.createElement("tr");
    const patient = item.patients || {};
    const ward = item.wards || {};
    const department = ward.departments?.name || allDepartments.find(item => item.id === ward.department_id)?.name || "—";
    const date = item.admission_date ? new Date(item.admission_date).toLocaleString("en-IN") : "—";
    [item.admission_number || "Legacy admission", patient.patient_number || "—", patient.full_name || "—", department, ward.ward_name || "—", item.bed_number || "—", date, item.status || "Admitted"].forEach(value => {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.appendChild(cell);
    });
    admissionTableBody.appendChild(row);
  });
}

async function loadAdmissions() {
  admissionLoading.hidden = false;
  admissionError.hidden = true;
  try {
    await loadAdmissionOptions();
  } catch (error) {
    console.error("Admission loading error:", error);
    admissionError.textContent = "Unable to load wards or admissions. Check your hospital setup and access.";
    admissionError.hidden = false;
  } finally {
    admissionLoading.hidden = true;
  }
}

function renderPatients(searchTerm = "") {
  patientTableBody.replaceChildren();

  const term = searchTerm.trim().toLowerCase();
  const filteredPatients = allPatients.filter(patient => {
    const name = (patient.full_name || "").toLowerCase();
    const number = (patient.patient_number || "").toLowerCase();
    return name.includes(term) || number.includes(term);
  });

  patientCount.textContent = allPatients.length;
  emptyMessage.hidden = filteredPatients.length !== 0;

  if (filteredPatients.length === 0) {
    emptyMessage.textContent = term
      ? "No matching patients found."
      : "No patient records found.";
    return;
  }

  filteredPatients.forEach(patient => {
    const row = document.createElement("tr");
    const values = [
      patient.patient_number,
      patient.full_name,
      formatDate(patient.date_of_birth),
      patient.gender || "—",
      formatTimestamp(patient.created_at)
    ];

    values.forEach(value => {
      const cell = document.createElement("td");
      cell.textContent = value ?? "—";
      row.appendChild(cell);
    });

    const actionCell = document.createElement("td");
    if (currentProfile?.role === "hospital_admin") {
      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "danger-button patient-delete-button";
      deleteButton.textContent = "Delete";
      deleteButton.setAttribute("aria-label", `Delete patient ${patient.full_name || patient.patient_number}`);
      deleteButton.addEventListener("click", () => handlePatientDelete(patient, deleteButton));
      actionCell.appendChild(deleteButton);
    } else {
      actionCell.textContent = "View only";
    }
    row.appendChild(actionCell);
    patientTableBody.appendChild(row);
  });
}

async function handlePatientDelete(patient, button) {
  if (!currentProfile || currentProfile.role !== "hospital_admin") return;
  const confirmed = window.confirm(
    `Delete patient ${patient.full_name} (ID: ${patient.patient_number})? This also permanently deletes this patient's admission history, patient-specific nursing assignments and patient-specific handover clinical records. Ward-level handover records will remain.`
  );
  if (!confirmed) return;

  const typedPatientNumber = window.prompt(
    `To confirm permanent deletion, type this exact Patient ID:\\n${patient.patient_number}`
  );
  if (typedPatientNumber !== patient.patient_number) {
    if (typedPatientNumber !== null) window.alert("Patient ID did not match. Nothing was deleted.");
    return;
  }

  button.disabled = true;
  button.textContent = "Deleting...";
  try {
    await deletePatientRecord({
      supabase,
      profile: currentProfile,
      patientId: patient.id,
      confirmationPatientNumber: typedPatientNumber
    });
    await Promise.all([loadPatients(), loadAdmissions()]);
    window.alert("Patient record and linked patient-specific records deleted successfully.");
  } catch (error) {
    console.error("Patient deletion error:", error);
    window.alert(error.message || "Patient could not be deleted. No data was changed.");
    button.disabled = false;
    button.textContent = "Delete";
  }
}

async function loadPatients() {
  loadingMessage.hidden = false;
  errorMessage.hidden = true;
  emptyMessage.hidden = true;

  try {
    allPatients = await getPatientDirectory({ supabase, profile: currentProfile });
    renderPatients(patientSearch.value);

  } catch (error) {
    console.error("Patient loading error:", error);
    errorMessage.textContent =
      "Unable to load patients. Please check your access and connection.";
    errorMessage.hidden = false;
  } finally {
    loadingMessage.hidden = true;
  }
}

function withAccessTimeout(promise, stage, timeoutMs = 20000) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = window.setTimeout(() => {
      reject(new Error(stage + " timed out. Check your internet connection and Supabase availability, then refresh."));
    }, timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => window.clearTimeout(timeoutId));
}

async function protectPatientsPage() {
  adminRole.textContent = "Checking login session...";
  try {
    const session = await withAccessTimeout(getSession(), "Login session check");

    if (!session) {
      window.location.replace("login.html");
      return;
    }

    adminRole.textContent = "Checking hospital profile...";
    const profile = await withAccessTimeout(getProfile(session), "Hospital profile verification");

    if (profile?.role === "super_admin") {
      window.location.replace("dashboard.html");
      return;
    }

    if (!profile || !["hospital_admin", "nursing_superintendent", "deputy_superintendent", "assistant_nursing_superintendent", "staff_nurse", "ward_incharge"].includes(profile.role)) {
      loadingMessage.hidden = true;
      errorMessage.textContent = "You are not authorized to view patient records.";
      errorMessage.hidden = false;
      return;
    }

    if (!profile.hospital_id) {
      loadingMessage.hidden = true;
      errorMessage.textContent = "Your account is not assigned to a hospital. Please contact your administrator.";
      errorMessage.hidden = false;
      return;
    }

    currentProfile = profile;
  applyRoleSidebar(profile);
    adminName.textContent = profile.full_name || "User";
    adminRole.textContent = ({ staff_nurse: "Staff Nurse", ward_incharge: "Ward Incharge", deputy_superintendent: "Deputy Nursing Superintendent", assistant_nursing_superintendent: "Assistant Nursing Superintendent", hospital_admin: "Hospital Administrator", nursing_superintendent: "Nursing Superintendent" })[profile.role] || profile.role.replaceAll("_", " ");

    if (profile.role === "hospital_admin" && patientPurgeOpen) {
      patientPurgeOpen.hidden = false;
    }

    if (profile.role !== "hospital_admin") {
      const admissionSection = document.getElementById("admission-section");
      const admissionListSection = document.getElementById("admission-list-section");
      if (admissionSection) admissionSection.hidden = true;
      if (admissionListSection) admissionListSection.hidden = true;
      const registrationSection = patientForm.closest(".patient-form-section");
      if (registrationSection) registrationSection.hidden = true;
      const subtitle = document.querySelector(".dashboard-header p");
      if (subtitle) subtitle.textContent = profile.role === "ward_incharge" ? "View and search patients in your assigned wards only" : profile.role === "staff_nurse" ? "View and search your assigned patients only" : "View and search hospital patients";
    }

    const pageLoads = [loadPatients()];
    // Patient registration and admission are Hospital Admin responsibilities only.
    if (admissionForm && profile.role === "hospital_admin") {
      pageLoads.push(loadAdmissions());
    }
    await Promise.all(pageLoads);
  } catch (error) {
    console.error("Patient page authorization error:", error);
    loadingMessage.hidden = true;
    errorMessage.textContent = error.message || "Unable to verify your access. Please refresh or sign in again.";
    adminRole.textContent = "Access verification failed";
    errorMessage.hidden = false;
  }
}

patientForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentProfile || currentProfile.role !== "hospital_admin") {
    showFormMessage("Only Hospital Admin can register patients.", "error");
    return;
  }

  const fullName = patientName.value.trim();
  const dob = patientDob.value || null;
  const gender = patientGender.value || null;

  if (!fullName) {
    showFormMessage("Please enter the patient's full name.", "error");
    return;
  }

  if (dob && dob > todayString()) {
    showFormMessage("Date of birth cannot be in the future.", "error");
    return;
  }

  saveButton.disabled = true;
  saveButton.textContent = "Registering...";

  try {
    const patientData = {
      hospital_id: currentProfile.hospital_id,
      patient_number: generatePatientNumber(),
      full_name: fullName,
      date_of_birth: dob,
      gender
    };

    await registerPatient({ supabase, profile: currentProfile, payload: patientData });

    patientForm.reset();
    showFormMessage("Patient registered successfully.", "success");
    await loadPatients();
  } catch (error) {
    console.error("Patient registration error:", error);
    showFormMessage(
      "Patient registration failed. Please check your access and try again.",
      "error"
    );
  } finally {
    saveButton.disabled = false;
    saveButton.textContent = "Register Patient";
  }
});

admissionDate.value = localDateTimeValue();
admissionWard?.addEventListener("change", () => { updateAdmissionDepartment(); populateBedOptions(); });
admissionPaymentCategory?.addEventListener("change", () => {
  const needsInsurer = ["insurance", "tpa"].includes(admissionPaymentCategory.value);
  admissionInsurerGroup.hidden = !needsInsurer;
  admissionInsurer.required = needsInsurer;
  if (!needsInsurer) admissionInsurer.value = "";
});

admissionForm?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!currentProfile || currentProfile.role !== "hospital_admin") {
    showAdmissionMessage("Only Hospital Admin can admit patients.", "error");
    return;
  }
  const selectedWard = allWards.find(ward => ward.id === admissionWard.value);
  if (!admissionPatient.value || !admissionWard.value || !selectedWard?.department_id || !admissionDate.value) {
    showAdmissionMessage("Please select a patient, a ward linked to a department, and admission date/time.", "error");
    return;
  }
  const selectedDate = new Date(admissionDate.value);
  if (Number.isNaN(selectedDate.getTime()) || selectedDate > new Date()) {
    showAdmissionMessage("Admission date/time cannot be in the future.", "error");
    return;
  }
  saveAdmissionButton.disabled = true;
  saveAdmissionButton.textContent = "Saving Admission...";
  try {
    const attendantMobile = admissionAttendantMobile.value.trim();
    if (attendantMobile && !/^[6-9][0-9]{9}$/.test(attendantMobile)) {
      showAdmissionMessage("Enter a valid 10-digit Indian mobile number, or leave it blank.", "error");
      admissionAttendantMobile.focus();
      return;
    }
    const paymentCategory = admissionPaymentCategory.value || null;
    const insurerName = admissionInsurer.value.trim();
    if (["insurance", "tpa"].includes(paymentCategory) && !insurerName) {
      showAdmissionMessage("Enter the insurer / TPA name for this payment category.", "error");
      admissionInsurer.focus();
      return;
    }
    const admissionData = {
      hospital_id: currentProfile.hospital_id,
      admission_number: generateAdmissionNumber(admissionDate.value),
      patient_id: admissionPatient.value,
      ward_id: admissionWard.value,
      bed_id: admissionBed.value || null,
      bed_number: (() => {
        const selectedBed = allBeds.find(bed => bed.id === admissionBed.value);
        return selectedBed ? bedOptionValue(selectedBed) : null;
      })(),
      admission_date: selectedDate.toISOString(),
      admission_type: admissionType.value,
      provisional_diagnosis: admissionDiagnosis.value.trim() || null,
      presenting_complaints: admissionComplaints.value.trim() || null,
      referred_by: admissionReferredBy.value.trim() || null,
      treating_doctor: admissionTreatingDoctor.value.trim() || null,
      attendant_name: admissionAttendantName.value.trim() || null,
      attendant_relationship: admissionAttendantRelationship.value.trim() || null,
      attendant_mobile: attendantMobile || null,
      payment_category: paymentCategory,
      insurer_or_tpa: insurerName || null,
      consent_obtained: admissionConsent.checked,
      attendant_declaration: admissionAttendantDeclaration.checked,
      status: "admitted"
    };
    let admissionSaveError = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await admitPatient({ supabase, profile: currentProfile, payload: admissionData });
        admissionSaveError = null;
        break;
      } catch (error) {
        admissionSaveError = error;
        const errorText = [error.message || "", error.details || "", error.hint || ""].join(" ");
        if (error.code === "23505" && errorText.includes("admissions_hospital_admission_number_uidx") && attempt === 0) {
          admissionData.admission_number = generateAdmissionNumber(admissionDate.value);
          continue;
        }
        if (error.code === "23505" && errorText.includes("admissions_one_active_per_bed_uidx")) {
          throw new Error("This bed has just been assigned to another active admission. Refresh the list and select another bed.");
        }
        if (error.code === "23505" && errorText.includes("admissions_one_active_per_patient_uidx")) {
          throw new Error("This patient already has an active admission. Refresh the current admissions list and check the patient's status.");
        }
        break;
      }
    }
    if (admissionSaveError) throw admissionSaveError;
    admissionForm.reset();
    admissionDate.value = localDateTimeValue();
    allBeds = [];
    showAdmissionMessage("Patient admitted successfully.", "success");
    await loadAdmissionOptions();
  } catch (error) {
    console.error("Admission save error:", error);
    showAdmissionMessage(error.message || "Admission could not be saved. Check ward and admission permissions.", "error");
  } finally {
    saveAdmissionButton.disabled = false;
    saveAdmissionButton.textContent = "Confirm Admission";
  }
});

admissionForm?.addEventListener("reset", () => {
  admissionFormMessage.textContent = "";
  admissionFormMessage.className = "form-message";
  admissionInsurerGroup.hidden = true;
  admissionInsurer.required = false;
});

patientPurgeOpen?.addEventListener("click", async () => {
  if (!currentProfile || currentProfile.role !== "hospital_admin") return;
  patientPurgeMessage.textContent = "";
  patientPurgeMessage.className = "form-message";
  patientPurgePreview.textContent = "Checking patient records for this hospital...";
  patientPurgeHospitalName.value = "";
  patientPurgePhrase.value = "";
  patientPurgeConfirm.disabled = true;
  patientPurgeConfirm.textContent = "Delete permanently";
  patientPurgeSnapshot = null;
  patientPurgeDialog.showModal();
  try {
    patientPurgeSnapshot = await getPatientPurgePreview({ supabase, profile: currentProfile });
    const p = patientPurgeSnapshot;
    patientPurgePreview.textContent = [
      "Hospital: " + p.hospital_name,
      "Patient profiles: " + p.patient_count,
      "Admissions: " + p.admission_count,
      "Nursing assignments: " + p.assignment_count,
      "Patient-specific handover records: " + p.handover_patient_count,
      "Patient acknowledgements: " + p.acknowledgement_count,
      "Patient-specific handover alerts: " + p.patient_alert_count
    ].join("\n");
    patientPurgeConfirm.disabled = false;
  } catch (error) {
    console.error("Patient purge preview error:", error);
    patientPurgePreview.textContent = error.message || "Secure deletion preview is unavailable. The backend migration must be installed before this action can be used.";
    patientPurgeMessage.textContent = "Deletion is disabled until the secure hospital-scoped backend is available.";
    patientPurgeMessage.className = "form-message error";
  }
});

patientPurgeCancel?.addEventListener("click", () => patientPurgeDialog.close());

patientPurgeForm?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!currentProfile || currentProfile.role !== "hospital_admin" || !patientPurgeSnapshot) return;
  if (patientPurgeHospitalName.value !== patientPurgeSnapshot.hospital_name) {
    patientPurgeMessage.textContent = "Hospital name does not match exactly.";
    patientPurgeMessage.className = "form-message error";
    return;
  }
  if (patientPurgePhrase.value !== "DELETE ALL PATIENT DATA") {
    patientPurgeMessage.textContent = "Confirmation phrase does not match.";
    patientPurgeMessage.className = "form-message error";
    return;
  }
  patientPurgeConfirm.disabled = true;
  patientPurgeConfirm.textContent = "Deleting patient data...";
  try {
    const result = await purgeHospitalPatientData({
      supabase,
      profile: currentProfile,
      hospitalName: patientPurgeHospitalName.value,
      confirmationPhrase: patientPurgePhrase.value
    });
    patientPurgeMessage.textContent = "Deleted " + result.patient_count + " patient profiles and " + result.admission_count + " admissions.";
    patientPurgeMessage.className = "form-message success";
    patientPurgePreview.textContent = "Patient data purge completed. Ward-level handover records were preserved.";
    await Promise.all([loadPatients(), loadAdmissions()]);
    patientPurgeHospitalName.value = "";
    patientPurgePhrase.value = "";
    patientPurgeConfirm.textContent = "Deleted";
  } catch (error) {
    console.error("Patient purge error:", error);
    patientPurgeMessage.textContent = error.message || "Patient data could not be deleted.";
    patientPurgeMessage.className = "form-message error";
    patientPurgeConfirm.disabled = false;
    patientPurgeConfirm.textContent = "Delete permanently";
  }
});

patientSearch.addEventListener("input", () => {
  renderPatients(patientSearch.value);
});

patientForm.addEventListener("reset", () => {
  formMessage.textContent = "";
  formMessage.className = "form-message";
});

logoutButton.addEventListener("click", async () => {
  logoutButton.disabled = true;
  logoutButton.textContent = "Signing out...";

  try {
    await logout();
    window.location.replace("login.html");
  } catch (error) {
    console.error("Logout error:", error);
    logoutButton.disabled = false;
    logoutButton.textContent = "Sign Out";
  }
});


const sidebar = document.querySelector(".sidebar");
const sidebarToggle = document.querySelector(".sidebar-toggle");
if (sidebar && sidebarToggle) {
  sidebarToggle.addEventListener("click", () => {
    const isOpen = sidebar.classList.toggle("mobile-open");
    sidebarToggle.setAttribute("aria-expanded", String(isOpen));
    sidebarToggle.textContent = isOpen ? "✕ Close Menu" : "☰ Menu";
  });
  sidebar.querySelectorAll(".sidebar-nav a").forEach(link => {
    link.addEventListener("click", () => {
      if (window.matchMedia("(max-width: 650px)").matches) {
        sidebar.classList.remove("mobile-open");
        sidebarToggle.setAttribute("aria-expanded", "false");
        sidebarToggle.textContent = "☰ Menu";
      }
    });
  });
}

