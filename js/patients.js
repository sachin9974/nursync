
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

    if (!profile || profile.role !== "hospital_admin") {
      await logout();
      window.location.replace("login.html");
      return;
    }

    if (!profile.hospital_id) {
      throw new Error("Hospital Admin account has no hospital assigned.");
    }

    currentProfile = profile;
    adminName.textContent = profile.full_name || "Hospital Admin";
    adminRole.textContent = "Hospital Administrator";

    await loadPatients();
  } catch (error) {
    console.error("Patient page authorization error:", error);

    try {
      await logout();
    } catch (logoutError) {
      console.error("Session cleanup failed:", logoutError);
    }

    window.location.replace("login.html");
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

protectPatientsPage();
