
import { supabase } from "./core/supabase.js";
import { getSession, getProfile, logout } from "./core/auth.js";
import { applyRoleSidebar } from "./role-sidebar.js?v=hybrid-menu-20261221-3";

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

let currentProfile = null;
let allPatients = [];
let allWards = [];
let allBeds = [];
let activeAdmissions = [];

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
  const departmentName = ward?.departments?.name || "Department not assigned";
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
  const [{ data: wards, error: wardError }, { data: admissions, error: admissionErrorResult }, { data: beds, error: bedError }] = await Promise.all([
    supabase.from("wards").select("id, ward_name, department_id, departments(name)").eq("hospital_id", currentProfile.hospital_id).eq("is_active", true).order("ward_name"),
    supabase.from("admissions").select("id, admission_number, patient_id, ward_id, bed_id, bed_number, admission_date, status, patients(patient_number, full_name), wards(ward_name, department_id, departments(name))").eq("hospital_id", currentProfile.hospital_id).is("discharge_date", null).order("admission_date", { ascending: false }),
    supabase.from("nursing_beds").select("id, bed_name, bed_type, nursing_rooms!inner(id, name, ward_id, is_active)").eq("hospital_id", currentProfile.hospital_id).eq("is_active", true).eq("nursing_rooms.is_active", true)
  ]);
  if (wardError) throw wardError;
  if (admissionErrorResult) throw admissionErrorResult;
  if (bedError) throw bedError;
  allWards = wards || [];
  const activeWardIds = new Set(allWards.map(ward => ward.id));
  allBeds = (beds || []).map(bed => ({
    ...bed,
    ward_id: bed.nursing_rooms?.ward_id,
    room_name: bed.nursing_rooms?.name || "Room"
  })).filter(bed => bed.ward_id && activeWardIds.has(bed.ward_id));
  activeAdmissions = admissions || [];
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
    const department = ward.departments?.name || "—";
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

    patientTableBody.appendChild(row);
  });
}

async function loadPatients() {
  loadingMessage.hidden = false;
  errorMessage.hidden = true;
  emptyMessage.hidden = true;

  try {
    const { data, error } = await supabase
      .from("patients")
      .select("id, patient_number, full_name, date_of_birth, gender, created_at")
      .eq("hospital_id", currentProfile.hospital_id)
      .order("created_at", { ascending: false })
      .limit(1000);

    if (error) throw error;

    allPatients = data || [];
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

async function protectPatientsPage() {
  try {
    const session = await getSession();

    if (!session) {
      window.location.replace("login.html");
      return;
    }

    const profile = await getProfile(session);

    if (!profile || !["hospital_admin", "nursing_superintendent", "staff_nurse", "super_admin"].includes(profile.role)) {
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
    adminRole.textContent = ({ staff_nurse: "Staff Nurse", hospital_admin: "Hospital Administrator", nursing_superintendent: "Nursing Superintendent (Temporary Admission Setup)", super_admin: "Super Administrator" })[profile.role];

    if (profile.role === "staff_nurse" || profile.role === "super_admin") {
      const admissionSection = document.getElementById("admission-section");
      const admissionListSection = document.getElementById("admission-list-section");
      if (admissionSection) admissionSection.hidden = true;
      if (admissionListSection) admissionListSection.hidden = true;
    }

    if (profile.role === "nursing_superintendent") {
      const nav = document.getElementById("patients-sidebar-nav");
      if (nav) {
        const menuItems = [
          ["Dashboard", "dashboard.html"],
          ["Nursing Staff", "nursing_staff.html"],
          ["Patients", "patients.html"],
          ["Departments & Wards", "nursing-department.html"],
          ["Attendance", "attendance.html"],
          ["Duty Roster", "duty_roster.html"],
          ["Leave & Other Work", "dashboard.html#leave-other-work"],
          ["Nursing Handover", "nursing-handover.html"],
          ["User Account Management", "dashboard.html#account-management"],
          ["Reports", "dashboard.html#reports"],
          ["Profile / Settings", "dashboard.html#settings"]
        ];
        nav.replaceChildren();
        menuItems.forEach(([label, href]) => {
          const link = document.createElement("a");
          link.textContent = label;
          link.href = href;
          if (href === "patients.html") {
            link.classList.add("active");
            link.setAttribute("aria-current", "page");
          }
          nav.appendChild(link);
        });
      }
    }

    if (profile.role === "super_admin") {
      const registrationSection = patientForm.closest(".patient-form-section");
      if (registrationSection) registrationSection.hidden = true;
      const subtitle = document.querySelector(".dashboard-header p");
      if (subtitle) subtitle.textContent = "View-only patient records for your assigned hospital";
      const nav = document.querySelector(".sidebar-nav");
      if (nav) {
        nav.replaceChildren();
        [["Dashboard","dashboard.html"],["Hospitals","dashboard.html#hospitals"],["Hospital Overview","dashboard.html#hospital-overview"],["Reports","dashboard.html#reports"],["Settings","dashboard.html#settings"],["User Account Management","dashboard.html#account-management"],["Patients","patients.html"],["Nursing Staff","nursing_staff.html"],["Attendance","attendance.html"]].forEach(([label,href]) => { const link=document.createElement("a"); link.textContent=label; link.href=href; if(label==="Patients") link.classList.add("active"); nav.appendChild(link); });
      }
    }

    if (profile.role === "staff_nurse") {
      const registrationSection = patientForm.closest(".patient-form-section");
      if (registrationSection) registrationSection.hidden = true;
      const subtitle = document.querySelector(".dashboard-header p");
      if (subtitle) subtitle.textContent = "View and search hospital patient records";

      document.getElementById("staff-profile-page-nav").hidden = false;
      document.getElementById("nursing-staff-page-nav").hidden = true;
      document.getElementById("departments-page-nav").hidden = true;
      document.getElementById("wards-page-nav").textContent = "Wards / Units";

      // Match the approved Staff Nurse menu order without changing other roles.
      const patientsNav = document.getElementById("patients-sidebar-nav");
      const staffNurseMenuOrder = [
        'a[href="dashboard.html"]',
        "#staff-profile-page-nav",
        'a[href="attendance.html"]',
        'a[href="dashboard.html#roster"]',
        'a[href="patients.html"]',
        "#wards-page-nav",
        'a[href="dashboard.html#reports"]',
        'a[href="dashboard.html#settings"]'
      ];

      staffNurseMenuOrder.forEach(selector => {
        const link = patientsNav?.querySelector(selector);
        if (link) patientsNav.appendChild(link);
      });
    }

    const pageLoads = [loadPatients()];
    // Admission data is needed only for roles that can see the admission panels.
    // Load it alongside the patient list instead of waiting for the patient query first.
    if (admissionForm && ["hospital_admin", "nursing_superintendent"].includes(profile.role)) {
      pageLoads.push(loadAdmissions());
    }
    await Promise.all(pageLoads);
  } catch (error) {
    console.error("Patient page authorization error:", error);
    loadingMessage.hidden = true;
    errorMessage.textContent = error.message || "Unable to verify your access. Please refresh or sign in again.";
    errorMessage.hidden = false;
  }
}

patientForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentProfile || !["hospital_admin", "nursing_superintendent"].includes(currentProfile.role)) {
    showFormMessage("You are not authorized to register patients.", "error");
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

    const { error } = await supabase
      .from("patients")
      .insert(patientData);

    if (error) throw error;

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
  if (!currentProfile || !["hospital_admin", "nursing_superintendent"].includes(currentProfile.role)) {
    showAdmissionMessage("You are not authorized to admit patients.", "error");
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
      const { error } = await supabase.from("admissions").insert(admissionData);
      if (!error) {
        admissionSaveError = null;
        break;
      }
      admissionSaveError = error;
      const errorText = `${error.message || ""} ${error.details || ""} ${error.hint || ""}`;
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

protectPatientsPage();
