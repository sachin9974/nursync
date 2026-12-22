import { supabase } from "./core/supabase.js";
import { getSession, getProfile, logout } from "./core/auth.js";
import { applyRoleSidebar } from "./role-sidebar.js?v=hybrid-menu-20261221-3";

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
function dateToday() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
}
function currentWardId() { return $("ward-select").value; }

async function loadData() {
  message("Loading your assigned wards and staff...", "info");
  const { data: inchargeRows, error: inchargeError } = await supabase
    .from("nursing_incharge_ward_assignments")
    .select("ward_id")
    .eq("hospital_id", profile.hospital_id)
    .eq("nursing_incharge_id", profile.id)
    .eq("is_active", true);
  if (inchargeError) throw inchargeError;

  const wardIds = [...new Set((inchargeRows || []).map(x => x.ward_id))];
  if (!wardIds.length) {
    wards = [];
    $("ward-select").replaceChildren(new Option("No wards assigned to your account", ""));
    $("ward-select").disabled = true;
    staff = [];
    assignments = [];
    renderTables();
    message("Nursing Superintendent ne abhi aapko koi active ward assign nahi kiya hai.", "info");
    return;
  }

  const [{ data: wardRows, error: wardError }, { data: staffRows, error: staffError }, { data: assignmentRows, error: assignmentError }] = await Promise.all([
    supabase.from("wards").select("id, ward_name").eq("hospital_id", profile.hospital_id).eq("is_active", true).in("id", wardIds).order("ward_name"),
    supabase.from("nursing_staff").select("id, employee_id, full_name, qualification, employment_status, ward_id").eq("hospital_id", profile.hospital_id).eq("employment_status", "active").order("full_name"),
    supabase.from("nursing_staff_ward_assignments").select("id, nursing_staff_id, ward_id, assignment_type, effective_from, effective_to, is_active").eq("hospital_id", profile.hospital_id).eq("is_active", true)
  ]);
  if (wardError) throw wardError;
  if (staffError) throw staffError;
  if (assignmentError) throw assignmentError;

  wards = wardRows || [];
  staff = staffRows || [];
  assignments = assignmentRows || [];

  const select = $("ward-select");
  const previous = select.value;
  select.replaceChildren(new Option("Select your ward / unit", ""));
  wards.forEach(w => select.add(new Option(w.ward_name, w.id)));
  select.disabled = !wards.length;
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
    const { error } = await supabase.from("nursing_staff_ward_assignments").insert({
      hospital_id: profile.hospital_id,
      nursing_staff_id: person.id,
      ward_id: wardId,
      assignment_type: "primary",
      effective_from: dateToday(),
      is_active: true,
      assigned_by: profile.id
    });
    if (error) throw error;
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
    const { error } = await supabase.from("nursing_staff_ward_assignments").update({
      is_active: false,
      effective_to: dateToday()
    }).eq("id", assignment.id).eq("hospital_id", profile.hospital_id);
    if (error) throw error;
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
    if (!profile || profile.is_active === false) { await logout(); window.location.replace("login.html"); return; }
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
