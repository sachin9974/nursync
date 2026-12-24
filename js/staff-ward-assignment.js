import { setupSharedNavigation } from "./components/shared-navigation.js?v=20261224-navigation-1";
setupSharedNavigation();
import { supabase } from "./core/supabase.js";
import { getSession, getProfile, logout } from "./core/auth.js";
import { applyRoleSidebar } from "./role-sidebar.js?v=ward-incharge-fix-20261223-1";
import { getIndiaDateKey } from "./core/india-date.js";
import { getStaffWardWorkspace, assignStaffToWard, unassignStaffFromWard } from "./application/use-cases/staff-ward-assignment-workflows.js";

const $ = id => document.getElementById(id);

const sidebarToggle = document.querySelector(".sidebar-toggle");
const sidebar = document.querySelector(".sidebar");
if (sidebarToggle && sidebar) {
  sidebarToggle.addEventListener("click", () => {
    const isOpen = sidebar.classList.toggle("mobile-open");
    sidebarToggle.setAttribute("aria-expanded", String(isOpen));
  });
  sidebar.querySelectorAll(".sidebar-nav a").forEach(link => {
    link.addEventListener("click", () => {
      sidebar.classList.remove("mobile-open");
      sidebarToggle.setAttribute("aria-expanded", "false");
    });
  });
}
let profile = null;
let wards = [];
let staff = [];
let assignments = [];

function message(text, type = "info") {
  const el = $("assignment-message");
  el.textContent = text;
  el.className = "ward-message " + type;
}
function cell(row, value) {
  const td = document.createElement("td");
  td.textContent = value || "—";
  row.appendChild(td);
  return td;
}
function emptyRow(body, colspan, text) {
  const tr = document.createElement("tr");
  const td = document.createElement("td");
  td.colSpan = colspan;
  td.className = "ward-empty";
  td.textContent = text;
  tr.appendChild(td);
  body.replaceChildren(tr);
}
function dateToday() { return getIndiaDateKey(); }
function currentWardId() { return $("ward-select").value; }

async function loadData() {
  message("Loading your assigned wards and staff...", "info");
  const workspace = await getStaffWardWorkspace({ supabase, profile });
  wards = workspace.wards;
  staff = workspace.staff;
  assignments = workspace.assignments;

  if (!wards.length) {
    $("ward-select").replaceChildren(new Option("No wards assigned to your account", ""));
    $("ward-select").disabled = true;
    staff = [];
    assignments = [];
    renderTables();
    message("Nursing Superintendent ne abhi aapko koi active ward assign nahi kiya hai.", "info");
    return;
  }

  const select = $("ward-select");
  const previous = select.value;
  select.replaceChildren(new Option("Select your ward / unit", ""));
  wards.forEach(w => select.add(new Option(w.ward_name, w.id)));
  select.disabled = false;
  if (wards.some(w => w.id === previous)) select.value = previous;
  else if (wards.length === 1) select.value = wards[0].id;
  renderTables();
  message(wards.length + " assigned ward(s) loaded. Select a ward to manage its Staff Nurses.", "success");
}

function getActiveAssignment(staffId) {
  return assignments.find(a => a.nursing_staff_id === staffId) || null;
}
function renderTables() {
  const availableBody = $("available-staff");
  const assignedBody = $("assigned-staff");
  const wardId = currentWardId();
  const wardAssignments = assignments.filter(a => a.ward_id === wardId);
  const assignedIds = new Set(assignments.map(a => a.nursing_staff_id));
  const legacyWardStaff = wardId ? staff.filter(s => s.ward_id === wardId && !assignedIds.has(s.id)) : [];
  const available = staff.filter(s => !assignedIds.has(s.id) && !s.ward_id);
  $("available-count").textContent = String(available.length);
  $("assigned-count").textContent = String(wardAssignments.length + legacyWardStaff.length);

  if (!wardId) {
    emptyRow(assignedBody, 5, "Select a ward to view its assigned staff.");
  } else if (!wardAssignments.length && !legacyWardStaff.length) {
    emptyRow(assignedBody, 5, "No Staff Nurses assigned to this ward yet.");
  } else {
    assignedBody.replaceChildren();
    wardAssignments.forEach(a => {
      const s = staff.find(x => x.id === a.nursing_staff_id);
      if (!s) return;
      const tr = document.createElement("tr");
      cell(tr, s.employee_id);
      cell(tr, s.full_name);
      cell(tr, s.qualification);
      cell(tr, a.effective_from || "—");
      const actionCell = document.createElement("td");
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "ward-action remove"; btn.textContent = "Unassign";
      btn.addEventListener("click", () => deactivateAssignment(a, btn));
      actionCell.appendChild(btn); tr.appendChild(actionCell); assignedBody.appendChild(tr);
    });
    legacyWardStaff.forEach(s => {
      const tr = document.createElement("tr");
      cell(tr, s.employee_id);
      cell(tr, s.full_name);
      cell(tr, s.qualification);
      cell(tr, "Existing record");
      cell(tr, "Managed by Superintendent");
      assignedBody.appendChild(tr);
    });
    if (!assignedBody.children.length) emptyRow(assignedBody, 5, "No visible Staff Nurses in this ward.");
  }

  if (!available.length) emptyRow(availableBody, 4, "No unassigned active Staff Nurses available.");
  else {
    availableBody.replaceChildren();
    available.forEach(s => {
      const tr = document.createElement("tr");
      cell(tr, s.employee_id); cell(tr, s.full_name); cell(tr, s.qualification);
      const td = document.createElement("td");
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "ward-action"; btn.textContent = "Assign";
      btn.disabled = !wardId;
      btn.addEventListener("click", () => assignStaff(s, btn));
      td.appendChild(btn); tr.appendChild(td); availableBody.appendChild(tr);
    });
  }
}

async function assignStaff(person, button) {
  const wardId = currentWardId();
  if (!wardId || !wards.some(w => w.id === wardId)) return;
  if (!confirm("Assign " + person.full_name + " to " + wards.find(w => w.id === wardId).ward_name + "?")) return;
  button.disabled = true;
  try {
    await assignStaffToWard({ supabase, profile, staffId: person.id, wardId, effectiveFrom: dateToday() });
    message(person.full_name + " ko ward mein assign kar diya gaya.", "success");
    await loadData();
  } catch (error) {
    console.error("Staff ward assignment failed:", error);
    message(error.message || "Unable to assign Staff Nurse.", "error");
    button.disabled = false;
  }
}

async function deactivateAssignment(assignment, button) {
  if (!confirm("Is Staff Nurse ki current ward assignment end karni hai? Assignment history delete nahi hogi.")) return;
  button.disabled = true;
  try {
    await unassignStaffFromWard({ supabase, profile, assignmentId: assignment.id, effectiveTo: dateToday() });
    message("Ward assignment end kar di gayi. History retained hai.", "success");
    await loadData();
  } catch (error) {
    console.error("Ending staff ward assignment failed:", error);
    message(error.message || "Unable to end ward assignment.", "error");
    button.disabled = false;
  }
}

$("ward-select").addEventListener("change", renderTables);
$("refresh-assignment").addEventListener("click", async () => {
  $("refresh-assignment").disabled = true;
  try { await loadData(); }
  catch (e) { message(e.message || "Unable to refresh assignments.", "error"); }
  finally { $("refresh-assignment").disabled = false; }
});
$("logout-button").addEventListener("click", async () => {
  await logout();
  window.location.replace("login.html");
});

async function initialize() {
  try {
    const session = await getSession();
    if (!session) { window.location.replace("login.html"); return; }
    profile = await getProfile(session);
  applyRoleSidebar(profile);
    if (!profile || profile.is_active !== true) { await logout(); window.location.replace("login.html"); return; }
    if (profile.role !== "ward_incharge" || !profile.hospital_id) { window.location.replace("dashboard.html"); return; }
    $("admin-name").textContent = profile.full_name || "Ward Incharge";
    $("admin-role").textContent = "Ward Incharge";
    await loadData();
  } catch (error) {
    console.error("Ward assignment page initialization failed:", error);
    message(error.message || "Unable to load Staff Ward Assignment.", "error");
  }
}
initialize();
