import { setupSharedNavigation } from "./components/shared-navigation.js?v=20261224-navigation-1";
setupSharedNavigation();
import { supabase } from "./core/supabase.js";
import { getPatientAssignmentWorkspace, getAdditionalAssignmentStaff, assignPatientToStaff } from "./application/use-cases/patient-assignment-workflows.js";
import { getSession, getProfile, logout } from "./core/auth.js";
import { applyRoleSidebar } from "./role-sidebar.js?v=ward-incharge-fix-20261223-1";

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
let currentStage = "Page initialization";
let wards = [];
let admissions = [];
let staffByWard = new Map();
let assignmentByAdmission = new Map();
let assignmentHistory = [];
let staffById = new Map();
let patientByAdmission = new Map();

function message(text, type = "") {
  const el = $("page-message");
  el.textContent = text;
  el.className = `pa-message ${type ? "is-" + type : ""}`.trim();
}

function asUuid(value, label) {
  // Some UI state helpers return a Set; unwrap only an unambiguous single value.
  if (value instanceof Set) {
    if (value.size !== 1) throw new Error(`Invalid ${label}: expected one UUID, received a Set with ${value.size} values.`);
    value = value.values().next().value;
  }
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    console.error("Invalid UUID input:", label, value, Object.prototype.toString.call(value));
    throw new Error(`Invalid ${label}. Please sign out and sign in again; if it continues, contact the administrator.`);
  }
  return value;
}

async function labeledQuery(label, queryPromise) {
  const result = await queryPromise;
  if (result.error) {
    console.error(`Patient Assignment query failed [${label}]:`, result.error);
    throw new Error(`${label}: ${result.error.message}`);
  }
  return result;
}

function patientOf(admission) {
  return Array.isArray(admission.patient) ? admission.patient[0] : admission.patient;
}

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function addCell(row, value) {
  const cell = document.createElement("td");
  cell.textContent = value || "—";
  row.appendChild(cell);
}

async function loadData() {
  currentStage = "Validating Ward Incharge profile UUIDs";
  message("Loading your assigned wards and active admissions…");
  const hospitalId = asUuid(profile?.hospital_id, "hospital ID");
  const inchargeId = asUuid(profile?.id, "Ward Incharge profile ID");
  currentStage = "Fetching assigned wards, active admissions, Staff Nurses and assignment history";
  const workspace = await getPatientAssignmentWorkspace({ supabase, profile: { ...profile, hospital_id: hospitalId, id: inchargeId } });

  wards = workspace.wards;
  admissions = workspace.admissions;
  staffById.clear();
  workspace.staff.forEach(staff => staffById.set(staff.id, staff));
  const wardIds = [...new Set(wards.map(ward => ward.id))];
  const idsByWard = new Map(wardIds.map(id => [id, new Set()]));
  workspace.staff.forEach(staff => {
    if (staff.ward_id && idsByWard.has(staff.ward_id)) idsByWard.get(staff.ward_id).add(staff.id);
  });
  workspace.wardStaff.forEach(link => {
    if (idsByWard.has(link.ward_id)) idsByWard.get(link.ward_id).add(link.nursing_staff_id);
  });

  const missingIds = [...new Set([...idsByWard.values()].flatMap(ids => [...ids]))].filter(id => !staffById.has(id));
  if (missingIds.length) {
    currentStage = "Fetching Staff Nurse records linked by ward assignment";
    const additionalStaff = await getAdditionalAssignmentStaff({ supabase, profile, staffIds: missingIds });
    additionalStaff.forEach(staff => staffById.set(staff.id, staff));
  }

  staffByWard = idsByWard;
  assignmentByAdmission.clear();
  assignmentHistory = workspace.assignments;
  patientByAdmission.clear();
  admissions.forEach(admission => patientByAdmission.set(admission.id, admission));
  const activeAdmissionIds = new Set(admissions.map(admission => admission.id));
  assignmentHistory.forEach(item => {
    if (item.status === "active" && activeAdmissionIds.has(item.admission_id) && !assignmentByAdmission.has(item.admission_id)) {
      assignmentByAdmission.set(item.admission_id, item);
    }
  });
  render();
  message("Patient allocation is ready. Reassignment keeps the previous assignment in history.");
}

function render() {
  $("ward-count").textContent = wards.length;
  $("patient-count").textContent = admissions.length;
  $("assigned-count").textContent = assignmentByAdmission.size;
  const root = $("ward-patient-groups");
  root.replaceChildren();

  if (!admissions.length) {
    const empty = document.createElement("p");
    empty.className = "pa-empty";
    empty.textContent = "No active patient admissions found in your assigned wards.";
    root.appendChild(empty);
  }

  wards.forEach(ward => {
    const groupAdmissions = admissions.filter(item => item.ward_id === ward.id);
    const group = document.createElement("section");
    group.className = "pa-ward-group";
    const title = document.createElement("div");
    title.className = "pa-ward-title";
    const name = document.createElement("span");
    name.textContent = ward.ward_name;
    const count = document.createElement("span");
    count.textContent = `${groupAdmissions.length} active patient(s)`;
    title.append(name, count);
    group.appendChild(title);

    const list = document.createElement("div");
    list.className = "pa-patient-list";
    if (!groupAdmissions.length) {
      const empty = document.createElement("p");
      empty.className = "pa-empty";
      empty.textContent = "No active admissions in this ward.";
      list.appendChild(empty);
    }

    groupAdmissions.forEach(admission => {
      const patient = patientOf(admission) || {};
      const current = assignmentByAdmission.get(admission.id);
      const row = document.createElement("div");
      row.className = "pa-patient-row";

      const info = document.createElement("div");
      info.className = "pa-patient-info";
      const patientName = document.createElement("div");
      patientName.className = "pa-patient-name";
      patientName.textContent = patient.full_name || "Patient name unavailable";
      const meta = document.createElement("div");
      meta.className = "pa-patient-meta";
      meta.textContent = [patient.patient_number ? `ID: ${patient.patient_number}` : "", admission.bed_number ? `Bed: ${admission.bed_number}` : ""].filter(Boolean).join(" · ") || "Admission details unavailable";
      info.append(patientName, meta);

      const currentInfo = document.createElement("div");
      const currentStaff = current ? staffById.get(current.nursing_staff_id) : null;
      const currentLabel = document.createElement("div");
      currentLabel.className = "pa-current-assignee";
      currentLabel.textContent = current ? `Currently assigned: ${currentStaff?.full_name || current.staff_name_snapshot || "Staff Nurse"}` : "Not assigned";
      currentInfo.appendChild(currentLabel);

      const select = document.createElement("select");
      select.className = "pa-select";
      select.setAttribute("aria-label", `Select Staff Nurse for ${patient.full_name || "patient"}`);
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Select Staff Nurse";
      select.appendChild(placeholder);
      const staffIds = [...(staffByWard.get(ward.id) || [])];
      staffIds.map(id => staffById.get(id)).filter(staff => staff && staff.employment_status === "active")
        .sort((a,b) => a.full_name.localeCompare(b.full_name))
        .forEach(staff => {
          const option = document.createElement("option");
          option.value = staff.id;
          option.textContent = `${staff.full_name} · ${staff.employee_id || "No employee ID"}`;
          if (current?.nursing_staff_id === staff.id) option.selected = true;
          select.appendChild(option);
        });

      const button = document.createElement("button");
      button.type = "button";
      button.className = "pa-assign-button";
      button.textContent = current ? "Reassign" : "Assign";
      button.disabled = staffIds.length === 0;
      button.addEventListener("click", async () => {
        if (!select.value) {
          message("Please select a Staff Nurse first.", "error");
          return;
        }
        button.disabled = true;
        button.textContent = "Saving…";
        try {
          await assignPatientToStaff({
            supabase,
            profile,
            admissionId: admission.id,
            staffId: select.value
          });
          await loadData();
          message("Patient assignment saved successfully.", "success");
        } catch (error) {
          console.error("Patient assignment error:", error);
          message(error.message || "Unable to save patient assignment.", "error");
          button.disabled = false;
          button.textContent = current ? "Reassign" : "Assign";
        }
      });

      row.append(info, currentInfo, select, button);
      list.appendChild(row);
    });

    group.appendChild(list);
    root.appendChild(group);
  });

  renderHistory();
}

function renderHistory() {
  const body = $("history-body");
  body.replaceChildren();
  if (!assignmentHistory.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 5;
    cell.textContent = "No patient assignments have been made yet.";
    row.appendChild(cell);
    body.appendChild(row);
    return;
  }

  assignmentHistory.forEach(item => {
    const row = document.createElement("tr");
    const admission = patientByAdmission.get(item.admission_id);
    const patient = admission ? patientOf(admission) : null;
    const staff = staffById.get(item.nursing_staff_id);
    addCell(row, item.patient_name_snapshot || patient?.full_name || "Patient record");
    addCell(row, [item.ward_name_snapshot || wards.find(w => w.id === item.ward_id)?.ward_name, item.bed_number_snapshot || admission?.bed_number].filter(Boolean).join(" / "));
    addCell(row, item.staff_name_snapshot || staff?.full_name || "Staff Nurse");
    const status = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = "pa-status";
    badge.textContent = item.status;
    status.appendChild(badge);
    row.appendChild(status);
    addCell(row, formatDate(item.assigned_at));
    body.appendChild(row);
  });
}

$("refresh-button").addEventListener("click", () => loadData().catch(handleError));
$("logout-button").addEventListener("click", async () => {
  await logout();
  window.location.replace("login.html");
});

function handleError(error) {
  console.error("Patient assignment loading error at stage:", currentStage, error);
  message(`${currentStage}: ${error.message || "Unable to load patient assignment data."}`, "error");
}

async function initialize() {
  currentStage = "Checking login session";
  const session = await getSession();
  if (!session) {
    window.location.replace("login.html");
    return;
  }
  currentStage = "Loading authenticated user profile";
  profile = await getProfile(session);
  applyRoleSidebar(profile);
  if (!profile || profile.is_active !== true || !profile.hospital_id || profile.role !== "ward_incharge") {
    message("This page is available only to an authorized Ward Incharge.", "error");
    $("admin-role").textContent = "Access restricted";
    return;
  }
  currentStage = "Preparing Ward Incharge dashboard";
  $("admin-name").textContent = profile.full_name || "Ward Incharge";
  $("admin-role").textContent = "Ward Incharge";
  await loadData();
}

initialize().catch(handleError);
