
import { supabase } from "./supabase.js";
import { getSession, getProfile, logout } from "./auth.js";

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

let currentProfile = null;
let allPatients = [];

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

    const profile = await getProfile();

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
    adminName.textContent = profile.full_name || "User";
    adminRole.textContent = ({ staff_nurse: "Staff Nurse", hospital_admin: "Hospital Administrator", nursing_superintendent: "Nursing Superintendent (Temporary Admission Setup)", super_admin: "Super Administrator" })[profile.role];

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

    await loadPatients();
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
