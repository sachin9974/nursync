import { supabase } from "./core/supabase.js";
import { getSession, getProfile, logout } from "./core/auth.js";
import { applyRoleSidebar } from "./role-sidebar.js?v=hybrid-menu-20261221-3";

const $ = id => document.getElementById(id);
const sidebarToggle = document.querySelector(".sidebar-toggle");
sidebarToggle?.addEventListener("click", () => {
  const sidebar = document.querySelector(".sidebar");
  const isOpen = sidebar.classList.toggle("mobile-open");
  sidebarToggle.setAttribute("aria-expanded", String(isOpen));
  sidebarToggle.textContent = isOpen ? "✕ Close Menu" : "☰ Menu";
});
document.querySelectorAll(".sidebar-nav a").forEach(link => {
  link.addEventListener("click", () => {
    document.querySelector(".sidebar")?.classList.remove("mobile-open");
    sidebarToggle?.setAttribute("aria-expanded", "false");
    if (sidebarToggle) sidebarToggle.textContent = "☰ Menu";
  });
});
let profile = null;

function message(text, error = false) {
  const el = $("page-message");
  el.textContent = text;
  el.className = `map-message ${error ? "is-error" : ""}`.trim();
}

async function loadPatients() {
  message("Loading your assigned patients…");
  const { data: links, error: linkError } = await supabase
    .from("nursing_patient_assignments")
    .select("admission_id,ward_id,assigned_at")
    .eq("hospital_id", profile.hospital_id)
    .eq("status", "active")
    .order("assigned_at", { ascending: false });
  if (linkError) throw linkError;

  const assignments = links || [];
  const root = $("patient-list");
  root.replaceChildren();
  $("assigned-count").textContent = assignments.length;

  if (!assignments.length) {
    const empty = document.createElement("p");
    empty.className = "map-empty";
    empty.textContent = "No patients are currently assigned to you. Please contact your Ward Incharge.";
    root.appendChild(empty);
    message("No active patient assignments found.");
    return;
  }

  const admissionIds = [...new Set(assignments.map(item => item.admission_id))];
  const { data: admissions, error: admissionError } = await supabase
    .from("admissions")
    .select("id,ward_id,bed_number,admission_date,patient:patients!admissions_patient_hospital_fkey(patient_number,full_name,gender)")
    .eq("hospital_id", profile.hospital_id)
    .in("id", admissionIds)
    .is("discharge_date", null);
  if (admissionError) throw admissionError;

  const wardIds = [...new Set((admissions || []).map(item => item.ward_id).filter(Boolean))];
  const { data: wardRows, error: wardError } = wardIds.length
    ? await supabase.from("wards").select("id,ward_name").eq("hospital_id", profile.hospital_id).in("id", wardIds)
    : { data: [], error: null };
  if (wardError) throw wardError;
  const wardNames = new Map((wardRows || []).map(ward => [ward.id, ward.ward_name]));
  const admissionById = new Map((admissions || []).map(item => [item.id, item]));

  assignments.forEach(link => {
    const admission = admissionById.get(link.admission_id);
    if (!admission) return;
    const patient = Array.isArray(admission.patient) ? admission.patient[0] : admission.patient;
    const card = document.createElement("article");
    card.className = "map-card";
    const details = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = patient?.full_name || "Patient name unavailable";
    const meta = document.createElement("div");
    meta.className = "map-meta";
    meta.textContent = [
      patient?.patient_number ? `Patient ID: ${patient.patient_number}` : "",
      wardNames.get(admission.ward_id) || "Ward unavailable",
      admission.bed_number ? `Bed: ${admission.bed_number}` : ""
    ].filter(Boolean).join(" · ");
    details.append(name, meta);
    const status = document.createElement("span");
    status.className = "pa-status";
    status.textContent = "Assigned to me";
    card.append(details, status);
    root.appendChild(card);
  });
  message("Your current assigned patient list is up to date.");
}

function handleError(error) {
  console.error("Assigned patients loading error:", error);
  message(error.message || "Unable to load your assigned patients.", true);
}

$("refresh-button").addEventListener("click", () => loadPatients().catch(handleError));
$("logout-button").addEventListener("click", async () => {
  await logout();
  window.location.replace("login.html");
});

async function initialize() {
  const session = await getSession();
  if (!session) {
    window.location.replace("login.html");
    return;
  }
  profile = await getProfile(session);
  applyRoleSidebar(profile);
  if (!profile || !profile.hospital_id || profile.role !== "staff_nurse") {
    message("This page is available only to an authorized Staff Nurse.", true);
    return;
  }
  $("staff-name").textContent = profile.full_name || "Staff Nurse";
  await loadPatients();
}
initialize().catch(handleError);
