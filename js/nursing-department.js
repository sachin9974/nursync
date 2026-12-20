import { supabase } from "./supabase.js";
import { getSession, getProfile, logout } from "./auth.js";

const $ = id => document.getElementById(id);
const message = $("page-message");
const departmentForm = $("department-form");
const wardForm = $("ward-form");
const departmentList = $("department-list");
const wardList = $("ward-list");
const roomForm = $("room-form"), bedForm = $("bed-form");
const roomList = $("room-list"), bedList = $("bed-list");
const roomWard = $("room-ward"), bedRoom = $("bed-room");
const wardDepartment = $("ward-department");
const MANAGE_ROLES = ["hospital_admin", "nursing_superintendent", "deputy_superintendent", "nursing_supervisor"];
let canManage = false;
let profile = null;
let departments = [];
let wards = [];
let rooms = [];
let beds = [];
let occupiedBedIds = new Set();

// Standard nursing departments seeded once for a hospital with no departments.
const DEFAULT_DEPARTMENTS = [
  "General Medicine",
  "General Surgery",
  "Obstetrics & Gynaecology",
  "Paediatrics",
  "Orthopaedics",
  "Emergency Department",
  "Intensive Care Unit (ICU)",
  "Neonatal Intensive Care Unit (NICU)",
  "Paediatric Intensive Care Unit (PICU)",
  "Operation Theatre",
  "Labour Room",
  "Cardiology",
  "Neurology",
  "Dialysis",
  "Oncology",
  "ENT",
  "Ophthalmology",
  "Dermatology",
  "Psychiatry",
  "Dental"
];

async function seedDefaultDepartments() {
  if (!canManage) return;
  const { count, error } = await supabase
    .from("departments")
    .select("id", { count: "exact", head: true })
    .eq("hospital_id", profile.hospital_id);
  if (error) throw error;
  if (count > 0) return;

  const rows = DEFAULT_DEPARTMENTS.map(name => ({
    hospital_id: profile.hospital_id,
    name,
    description: "Standard hospital nursing department"
  }));
  const result = await supabase.from("departments").insert(rows);
  if (result.error) throw result.error;
}

function showMessage(text, type = "") {
  message.textContent = text;
  message.className = `department-message ${type}`.trim();
}
function escapeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
}
function setFormMode(type, record = null) {
  if (type === "department") {
    $("department-id").value = record?.id || "";
    $("department-name").value = record?.name || "";
    $("department-description").value = record?.description || "";
    $("save-department").textContent = record ? "Save Changes" : "Add Department";
    $("cancel-department").hidden = !record;
    if (record) $("department-name").focus();
  } else {
    $("ward-id").value = record?.id || "";
    $("ward-department").value = record?.department_id || "";
    $("ward-name").value = record?.ward_name || "";
    $("ward-capacity").value = record?.bed_capacity ?? 0;
    $("ward-description").value = record?.description || "";
    $("save-ward").textContent = record ? "Save Changes" : "Add Ward / Unit";
    $("cancel-ward").hidden = !record;
    if (record) $("ward-name").focus();
  }
}
function renderDepartments() {
  departmentList.replaceChildren();
  if (!departments.length) {
    departmentList.innerHTML = '<tr><td colspan="3">No departments added yet.</td></tr>';
  } else departments.forEach(item => {
    const row = document.createElement("tr");
    row.innerHTML = `<td>${escapeText(item.name)}</td><td><span class="department-status ${item.is_active ? "active" : "inactive"}">${item.is_active ? "Active" : "Inactive"}</span></td><td><div class="department-row-actions"><button type="button" data-action="edit-department" data-id="${item.id}">Edit</button><button type="button" data-action="toggle-department" data-id="${item.id}">${item.is_active ? "Deactivate" : "Activate"}</button></div></td>`;
    departmentList.appendChild(row);
  });
  const previous = wardDepartment.value;
  wardDepartment.replaceChildren(new Option("Select department", ""));
  departments.filter(item => item.is_active).forEach(item => wardDepartment.add(new Option(item.name, item.id)));
  if ([...wardDepartment.options].some(option => option.value === previous)) wardDepartment.value = previous;
  $("save-ward").disabled = !MANAGE_ROLES.includes(profile.role) || !departments.some(item => item.is_active);
}
function renderWards() {
  wardList.replaceChildren();
  if (!wards.length) {
    wardList.innerHTML = '<tr><td colspan="4">No wards / units added yet.</td></tr>';
    return;
  }
  wards.forEach(item => {
    const department = departments.find(entry => entry.id === item.department_id);
    const row = document.createElement("tr");
    row.innerHTML = `<td>${escapeText(item.ward_name)}</td><td>${escapeText(department?.name || "Unlinked")}</td><td><span class="department-status ${item.is_active ? "active" : "inactive"}">${item.is_active ? "Active" : "Inactive"}</span></td><td><div class="department-row-actions"><button type="button" data-action="edit-ward" data-id="${item.id}">Edit</button><button type="button" data-action="toggle-ward" data-id="${item.id}">${item.is_active ? "Deactivate" : "Activate"}</button></div></td>`;
    wardList.appendChild(row);
  });
}
async function loadRecords() {
  showMessage("Loading departments, wards, rooms and beds...");
  const results = await Promise.all([
    supabase.from("departments").select("id,name,description,is_active").eq("hospital_id", profile.hospital_id).order("name"),
    supabase.from("wards").select("id,department_id,ward_name,bed_capacity,description,is_active").eq("hospital_id", profile.hospital_id).order("ward_name"),
    supabase.from("nursing_rooms").select("id,ward_id,name,description,is_active").eq("hospital_id", profile.hospital_id).order("name"),
    supabase.from("nursing_beds").select("id,room_id,bed_name,bed_type,is_active").eq("hospital_id", profile.hospital_id).order("bed_name"),
    supabase.from("admissions").select("bed_id").eq("hospital_id", profile.hospital_id).eq("status", "admitted").is("discharge_date", null).not("bed_id", "is", null)
  ]);
  for (const result of results) if (result.error) throw result.error;
  departments = results[0].data || []; wards = results[1].data || [];
  rooms = results[2].data || []; beds = results[3].data || [];
  occupiedBedIds = new Set((results[4].data || []).map(item => item.bed_id).filter(Boolean));
  renderDepartments(); renderWards(); renderRoomsBeds();
  showMessage("Loaded " + departments.length + " departments · " + wards.length + " wards · " + rooms.length + " rooms · " + beds.length + " beds.", "success");
}
function renderRoomsBeds() {
  roomList.replaceChildren(); bedList.replaceChildren();
  if (!rooms.length) roomList.innerHTML = '<tr><td colspan="4">No rooms added yet.</td></tr>';
  rooms.forEach(item => {
    const ward = wards.find(w => w.id === item.ward_id);
    const row = document.createElement("tr");
    row.innerHTML = '<td>' + escapeText(item.name) + '</td><td>' + escapeText(ward ? ward.ward_name : "Unlinked") + '</td><td><span class="department-status ' + (item.is_active ? "active" : "inactive") + '">' + (item.is_active ? "Active" : "Inactive") + '</span></td><td><div class="department-row-actions"><button type="button" data-action="edit-room" data-id="' + item.id + '">Edit</button><button type="button" data-action="toggle-room" data-id="' + item.id + '">' + (item.is_active ? "Deactivate" : "Activate") + '</button></div></td>';
    roomList.appendChild(row);
  });
  if (!beds.length) bedList.innerHTML = '<tr><td colspan="5">No beds added yet.</td></tr>';
  beds.forEach(item => {
    const room = rooms.find(r => r.id === item.room_id);
    const ward = room ? wards.find(w => w.id === room.ward_id) : null;
    const row = document.createElement("tr");
    const occupied = occupiedBedIds.has(item.id);
    row.innerHTML = '<td>' + escapeText(item.bed_name) + '</td><td>' + escapeText(room ? room.name : "Unlinked") + '</td><td>' + escapeText(ward ? ward.ward_name : "Unlinked") + '</td><td><span class="department-status ' + (item.is_active ? "active" : "inactive") + '">' + (item.is_active ? "Active" : "Inactive") + '</span></td><td><span class="department-status ' + (occupied ? "inactive" : "active") + '">' + (occupied ? "Occupied" : "Available") + '</span></td><td><div class="department-row-actions"><button type="button" data-action="edit-bed" data-id="' + item.id + '">Edit</button><button type="button" data-action="toggle-bed" data-id="' + item.id + '" ' + (occupied && item.is_active ? "disabled title=\\"Cannot deactivate a bed with an active admission\\"" : "") + '>' + (item.is_active ? "Deactivate" : "Activate") + '</button></div></td>';
    bedList.appendChild(row);
  });
  const oldWard = roomWard.value, oldRoom = bedRoom.value;
  roomWard.replaceChildren(new Option("Select ward / unit", ""));
  wards.filter(w => w.is_active).forEach(w => roomWard.add(new Option(w.ward_name, w.id)));
  if (oldWard) roomWard.value = oldWard;
  bedRoom.replaceChildren(new Option("Select room", ""));
  rooms.filter(r => r.is_active && wards.some(w => w.id === r.ward_id && w.is_active)).forEach(r => bedRoom.add(new Option(r.name, r.id)));
  if (oldRoom) bedRoom.value = oldRoom;
  $("save-room").disabled = !canManage || !wards.some(w => w.is_active);
  $("save-bed").disabled = !canManage || !rooms.some(r => r.is_active);
}
function resetRoomForm(record = null) {
  $("room-id").value = record ? record.id : ""; roomWard.value = record ? record.ward_id : "";
  $("room-name").value = record ? record.name : ""; $("room-description").value = record ? (record.description || "") : "";
  $("save-room").textContent = record ? "Save Changes" : "Add Room"; $("cancel-room").hidden = !record;
}
function resetBedForm(record = null) {
  $("bed-id").value = record ? record.id : ""; bedRoom.value = record ? record.room_id : "";
  $("bed-name").value = record ? record.bed_name : ""; $("bed-type").value = record ? (record.bed_type || "") : "";
  $("save-bed").textContent = record ? "Save Changes" : "Add Bed"; $("cancel-bed").hidden = !record;
}
async function saveRoom(event) {
  event.preventDefault(); const id = $("room-id").value;
  const payload = {hospital_id:profile.hospital_id,ward_id:roomWard.value,name:$("room-name").value.trim(),description:$("room-description").value.trim() || null};
  if (!payload.ward_id || !payload.name) return;
  $("save-room").disabled = true;
  try { const result = id ? await supabase.from("nursing_rooms").update(payload).eq("id",id).eq("hospital_id",profile.hospital_id) : await supabase.from("nursing_rooms").insert(payload);
    if (result.error) throw result.error; resetRoomForm(); await loadRecords(); showMessage(id ? "Room updated." : "Room added.","success");
  } catch(error) { console.error(error); showMessage(error.message || "Unable to save room.","error"); } finally { $("save-room").disabled = false; }
}
async function saveBed(event) {
  event.preventDefault(); const id = $("bed-id").value;
  const payload = {hospital_id:profile.hospital_id,room_id:bedRoom.value,bed_name:$("bed-name").value.trim(),bed_type:$("bed-type").value || null};
  if (!payload.room_id || !payload.bed_name) return;
  $("save-bed").disabled = true;
  try { const result = id ? await supabase.from("nursing_beds").update(payload).eq("id",id).eq("hospital_id",profile.hospital_id) : await supabase.from("nursing_beds").insert(payload);
    if (result.error) throw result.error; resetBedForm(); await loadRecords(); showMessage(id ? "Bed updated." : "Bed added.","success");
  } catch(error) { console.error(error); showMessage(error.message || "Unable to save bed.","error"); } finally { $("save-bed").disabled = false; }
}
async function toggleRoomBed(table, record) {
  if (table === "nursing_beds" && record.is_active && occupiedBedIds.has(record.id)) {
    showMessage("This bed has an active admission. Discharge or reassign the patient before deactivating it.", "error");
    return;
  }
  const label = table === "nursing_rooms" ? "room" : "bed";
  if (!confirm((record.is_active ? "Deactivate " : "Activate ") + label + "?")) return;
  try { const result = await supabase.from(table).update({is_active:!record.is_active}).eq("id",record.id).eq("hospital_id",profile.hospital_id);
    if (result.error) throw result.error; await loadRecords(); showMessage(label + " status updated.","success");
  } catch(error) { console.error(error); showMessage(error.message || "Unable to update status.","error"); }
}
async function saveDepartment(event) {
  event.preventDefault();
  const id = $("department-id").value;
  const name = $("department-name").value.trim();
  if (!name) return;
  const button = $("save-department");
  button.disabled = true;
  try {
    const payload = { hospital_id: profile.hospital_id, name, description: $("department-description").value.trim() || null };
    const result = id
      ? await supabase.from("departments").update(payload).eq("id", id).eq("hospital_id", profile.hospital_id)
      : await supabase.from("departments").insert(payload);
    if (result.error) throw result.error;
    setFormMode("department");
    await loadRecords();
    showMessage(id ? "Department updated." : "Department added.", "success");
  } catch (error) {
    console.error(error); showMessage(error.message || "Unable to save department.", "error");
  } finally { button.disabled = false; }
}
async function saveWard(event) {
  event.preventDefault();
  const id = $("ward-id").value;
  const name = $("ward-name").value.trim();
  const departmentId = wardDepartment.value;
  if (!name || !departmentId) return;
  const button = $("save-ward");
  button.disabled = true;
  try {
    const payload = {
      hospital_id: profile.hospital_id, department_id: departmentId, ward_name: name,
      bed_capacity: Number($("ward-capacity").value || 0),
      description: $("ward-description").value.trim() || null
    };
    const result = id
      ? await supabase.from("wards").update(payload).eq("id", id).eq("hospital_id", profile.hospital_id)
      : await supabase.from("wards").insert(payload);
    if (result.error) throw result.error;
    setFormMode("ward");
    await loadRecords();
    showMessage(id ? "Ward / Unit updated." : "Ward / Unit added.", "success");
  } catch (error) {
    console.error(error); showMessage(error.message || "Unable to save ward.", "error");
  } finally { button.disabled = false; }
}
async function toggleStatus(table, record) {
  const label = table === "departments" ? "Department" : "Ward / Unit";
  if (!confirm(`${record.is_active ? "Deactivate" : "Activate"} ${label}: ${table === "departments" ? record.name : record.ward_name}?`)) return;
  try {
    const { error } = await supabase.from(table).update({ is_active: !record.is_active }).eq("id", record.id).eq("hospital_id", profile.hospital_id);
    if (error) throw error;
    await loadRecords();
    showMessage(`${label} status updated.`, "success");
  } catch (error) { console.error(error); showMessage(error.message || "Unable to update status.", "error"); }
}
departmentList.addEventListener("click", event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const record = departments.find(item => item.id === button.dataset.id);
  if (!record) return;
  if (button.dataset.action === "edit-department") setFormMode("department", record);
  if (button.dataset.action === "toggle-department") toggleStatus("departments", record);
});
wardList.addEventListener("click", event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const record = wards.find(item => item.id === button.dataset.id);
  if (!record) return;
  if (button.dataset.action === "edit-ward") setFormMode("ward", record);
  if (button.dataset.action === "toggle-ward") toggleStatus("wards", record);
});
roomForm.addEventListener("submit", saveRoom);
bedForm.addEventListener("submit", saveBed);
$("cancel-room").addEventListener("click", () => resetRoomForm());
$("cancel-bed").addEventListener("click", () => resetBedForm());
roomList.addEventListener("click", event => { const b=event.target.closest("button[data-action]"); if(!b)return; const r=rooms.find(x=>x.id===b.dataset.id); if(!r)return; if(b.dataset.action==="edit-room")resetRoomForm(r); else toggleRoomBed("nursing_rooms",r); });
bedList.addEventListener("click", event => { const b=event.target.closest("button[data-action]"); if(!b)return; const r=beds.find(x=>x.id===b.dataset.id); if(!r)return; if(b.dataset.action==="edit-bed")resetBedForm(r); else toggleRoomBed("nursing_beds",r); });
departmentForm.addEventListener("submit", saveDepartment);
wardForm.addEventListener("submit", saveWard);
$("cancel-department").addEventListener("click", () => setFormMode("department"));
$("cancel-ward").addEventListener("click", () => setFormMode("ward"));
$("logout-button").addEventListener("click", async () => { await logout(); window.location.replace("login.html"); });
const sidebar = document.querySelector(".sidebar");
const sidebarToggle = document.querySelector(".sidebar-toggle");
sidebarToggle?.addEventListener("click", () => {
  const open = sidebar.classList.toggle("mobile-open");
  sidebarToggle.setAttribute("aria-expanded", String(open));
  sidebarToggle.textContent = open ? "✕ Close Menu" : "☰ Menu";
});
async function initialize() {
  try {
    const session = await getSession();
    if (!session) { window.location.replace("login.html"); return; }
    profile = await getProfile();
    if (!profile?.hospital_id) throw new Error("Your account is not assigned to a hospital.");
    $("admin-name").textContent = profile.full_name || "User";
    $("admin-role").textContent = profile.role.replaceAll("_", " ");
    canManage = MANAGE_ROLES.includes(profile.role);
    if (!canManage) {
      document.body.classList.add("view-only");
      departmentForm.hidden = true;
      wardForm.hidden = true;
      roomForm.hidden = true;
      bedForm.hidden = true;
      document.querySelectorAll(".department-row-actions").forEach(node => node.remove());
      showMessage("View-only access. Only Hospital Admin, Nursing Superintendent, Deputy Superintendent and Nursing Supervisor can manage departments and wards.", "info");
    }
    await seedDefaultDepartments();
    await loadRecords();
    if (!canManage) showMessage(`View-only access · ${departments.length} departments · ${wards.length} wards / units.`);
  } catch (error) {
    console.error("Department module initialization failed:", error);
    showMessage(error.message || "Unable to open Department & Ward module.", "error");
  }
}
supabase.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_OUT" || !session) window.location.replace("login.html");
});
initialize();
