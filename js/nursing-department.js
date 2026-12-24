import { setupSharedNavigation } from "./components/shared-navigation.js?v=20261224-menu-stability-2";
setupSharedNavigation();
import { supabase } from "./core/supabase.js";
import { getSession, getProfile, logout } from "./core/auth.js";
import { applyRoleSidebar } from "./role-sidebar.js?v=20261224-menu-stability-2";
import { getNursingStructure, saveNursingStructure, changeNursingStructureStatus } from "./application/use-cases/nursing-structure-workflows.js";
import { canUseRolePolicy } from "./core/authorization.js?v=20261224-nursing-admin-only-2";

const $ = id => document.getElementById(id);
const MANAGE_ROLES = ["hospital_admin"];
const NON_ADMITTING_DEPARTMENTS = new Set(["operation theatre", "radiology", "laboratory", "blood bank", "dialysis"]);
let profile = null;
let canManage = false;
let floors = [];
let departments = [];
let rooms = [];
let wards = [];
let beds = [];
let occupiedBedIds = new Set();

const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));

function msg(message, type = "") {
  const target = $("page-message");
  if (!target) return;
  target.textContent = message;
  target.className = ("department-message " + type).trim();
}

const logoutButton = $("logout-button");
if (logoutButton) {
  logoutButton.addEventListener("click", async () => {
    if (logoutButton.disabled) return;
    logoutButton.disabled = true;
    logoutButton.textContent = "Signing Out...";
    try {
      await logout();
      window.location.replace("login.html");
    } catch (error) {
      console.error("NurSync sign out failed:", error);
      msg(error?.message || "Sign out failed. Please try again.", "error");
      logoutButton.disabled = false;
      logoutButton.textContent = "Sign Out";
    }
  });
}

function options(element, placeholder, rows, label, selected = "") {
  if (!element) return;
  element.replaceChildren(new Option(placeholder, ""));
  rows.filter(row => row.is_active).forEach(row => element.add(new Option(label(row), row.id)));
  if (selected && [...element.options].some(option => option.value === selected)) {
    element.value = selected;
  }
}

function panelForms() {
  ["floor-form", "department-form", "room-form", "ward-form", "bed-form"].forEach(id => {
    const form = $(id);
    if (form) form.hidden = true;
  });
}

window.addEventListener("focus", () => {
  if (profile?.role === "hospital_admin" && document.visibilityState === "visible") {
    loadRecords().catch(error => {
      console.error("Department and bed occupancy refresh failed:", error);
      msg(error?.message || "Unable to refresh bed occupancy.", "error");
    });
  }
});

async function loadRecords() {
  msg("Loading floor, department, room, ward and bed records...");
  const result = await getNursingStructure({ supabase, profile });
  floors = result.floors || [];
  departments = (result.departments || []).filter(row => !NON_ADMITTING_DEPARTMENTS.has(String(row.name || "").trim().toLocaleLowerCase()));
  rooms = result.rooms || [];
  wards = result.wards || [];
  beds = result.beds || [];
  occupiedBedIds = new Set(result.occupiedBedIds || []);
  renderAll();
  msg(
    "Loaded " + floors.length + " floors · " + departments.length +
    " departments · " + rooms.length + " rooms · " + wards.length +
    " wards · " + beds.length + " beds.",
    "success"
  );
}

function tableRows(id, rows, columns, entity) {
  const body = $(id);
  if (!body) return;
  body.replaceChildren();

  if (!rows.length) {
    body.innerHTML = '<tr><td colspan="' + (columns.length + (canManage ? 1 : 0)) + '">No records added yet.</td></tr>';
    return;
  }

  rows.forEach(row => {
    const tr = document.createElement("tr");
    const cells = columns.map(column =>
      "<td>" + (typeof column === "function" ? column(row) : esc(row[column])) + "</td>"
    ).join("");

    tr.innerHTML = cells + (canManage
      ? '<td><div class="department-row-actions">' +
        '<button type="button" data-action="edit" data-id="' + esc(row.id) + '" data-entity="' + entity + '">Edit</button>' +
        '<button type="button" data-action="toggle" data-id="' + esc(row.id) + '" data-entity="' + entity + '">' +
        (row.is_active ? "Deactivate" : "Activate") + "</button></div></td>"
      : "");

    body.appendChild(tr);
  });
}

function renderAll() {
  tableRows("floor-list", floors, ["name", "description", row => status(row)], "floor");
  tableRows("department-list", departments, ["name", row => nameOf(floors, row.floor_id), "description", row => status(row)], "department");
  tableRows("room-list", rooms, ["name", row => nameOf(departments, row.department_id), "description", row => status(row)], "room");
  tableRows("ward-list", wards, ["ward_name", row => nameOf(rooms, row.room_id), "bed_capacity", row => status(row)], "ward");
  tableRows("bed-list", beds, ["bed_name", row => nameOf(wards, row.ward_id), "bed_type", row => occupiedBedIds.has(row.id) ? "Occupied" : "Available", row => status(row)], "bed");

  const counts = { floor: floors.length, department: departments.length, room: rooms.length, ward: wards.length, bed: beds.length };
  Object.entries(counts).forEach(([key, count]) => {
    const summary = $("toggle-" + key + "-list");
    if (!summary || !summary.parentElement) return;
    const label = { floor: "Floors", department: "Departments", room: "Rooms", ward: "Wards / Units", bed: "Beds" }[key];
    summary.textContent = (summary.parentElement.open ? "Hide " : "View ") + label + " (" + count + ")";
  });

  const suggestions = [...new Set(
    departments.filter(row => row.is_active).map(row => row.name).filter(Boolean)
  )].sort((a, b) => a.localeCompare(b));
  const departmentOptions = $("department-name-options");
  if (departmentOptions) {
    departmentOptions.replaceChildren(...suggestions.map(name => {
      const option = document.createElement("option");
      option.value = name;
      return option;
    }));
  }

  options($("department-floor"), "Select floor", floors, row => row.name);
  options($("room-department"), "Select department", departments, row => row.name);
  options($("ward-room"), "Select room", rooms, row => row.name);
  options($("bed-ward"), "Select ward", wards, row => row.ward_name);

  if ($("save-department")) $("save-department").disabled = !floors.some(row => row.is_active);
  if ($("save-room")) $("save-room").disabled = !departments.some(row => row.is_active);
  if ($("save-ward")) $("save-ward").disabled = !rooms.some(row => row.is_active);
  if ($("save-bed")) $("save-bed").disabled = !wards.some(row => row.is_active);
}

function status(row) {
  return '<span class="department-status ' + (row.is_active ? "active" : "inactive") + '">' +
    (row.is_active ? "Active" : "Inactive") + "</span>";
}

function nameOf(rows, id) {
  const match = rows.find(row => row.id === id);
  return esc(match?.name || match?.ward_name || "Unassigned");
}

function resetForm(entity) {
  const form = $(entity + "-form");
  if (form) { form.reset(); form.hidden = true; }
  const idField = $(entity + "-id");
  if (idField) idField.value = "";

  const labels = { floor: "Floor", department: "Department", room: "Room", ward: "Ward / Unit", bed: "Bed" };
  const button = $("save-" + entity);
  if (button) button.textContent = "Add " + labels[entity];
  const cancel = $("cancel-" + entity);
  if (cancel) cancel.hidden = true;
}

function editRecord(entity, id) {
  const rows = { floor: floors, department: departments, room: rooms, ward: wards, bed: beds }[entity];
  const record = rows?.find(row => row.id === id);
  if (!record) return;

  $(entity + "-id").value = record.id;
  $(entity + "-form").hidden = false;
  const values = {
    floor: { "floor-name": record.name, "floor-description": record.description },
    department: { "department-floor": record.floor_id, "department-name": record.name, "department-description": record.description },
    room: { "room-department": record.department_id, "room-name": record.name, "room-description": record.description },
    ward: { "ward-room": record.room_id, "ward-name": record.ward_name, "ward-capacity": record.bed_capacity, "ward-description": record.description },
    bed: { "bed-ward": record.ward_id, "bed-name": record.bed_name, "bed-type": record.bed_type }
  }[entity];

  Object.entries(values).forEach(([key, value]) => {
    if ($(key)) $(key).value = value ?? "";
  });

  $("save-" + entity).textContent = "Save Changes";
  $("cancel-" + entity).hidden = false;
  $(entity + "-form").scrollIntoView({ behavior: "smooth", block: "center" });
}

async function saveEntity(entity, event) {
  event.preventDefault();
  const id = $(entity + "-id").value;
  const hospitalId = profile.hospital_id;
  const value = key => $(key).value.trim();
  let payload;

  if (entity === "floor") {
    payload = { hospital_id: hospitalId, name: value("floor-name"), description: value("floor-description") || null };
  } else if (entity === "department") {
    payload = { hospital_id: hospitalId, floor_id: value("department-floor"), name: value("department-name"), description: value("department-description") || null };
  } else if (entity === "room") {
    const department = departments.find(row => row.id === value("room-department"));
    if (!department?.floor_id) {
      msg("Selected department is not assigned to a floor.", "error");
      return;
    }
    payload = { hospital_id: hospitalId, floor_id: department.floor_id, department_id: department.id, name: value("room-name"), description: value("room-description") || null };
  } else if (entity === "ward") {
    const room = rooms.find(row => row.id === value("ward-room"));
    if (!room) {
      msg("Select a valid room.", "error");
      return;
    }
    payload = { hospital_id: hospitalId, room_id: room.id, department_id: room.department_id, ward_name: value("ward-name"), bed_capacity: Number(value("ward-capacity") || 0), description: value("ward-description") || null };
  } else if (entity === "bed") {
    const ward = wards.find(row => row.id === value("bed-ward"));
    if (!ward) {
      msg("Select a valid ward.", "error");
      return;
    }
    payload = { hospital_id: hospitalId, ward_id: ward.id, room_id: ward.room_id, bed_name: value("bed-name"), bed_type: value("bed-type") || null };
  }

  const button = $("save-" + entity);
  button.disabled = true;
  try {
    const previousRoomId = entity === "ward" && id ? wards.find(row => row.id === id)?.room_id : null;
    await saveNursingStructure({ supabase, profile, entity, id: id || null, payload, previousRoomId });
    resetForm(entity);
    await loadRecords();
    msg((id ? "Updated " : "Added ") + entity + ".", "success");
  } catch (error) {
    console.error(error);
    msg(error?.message || "Unable to save " + entity + ".", "error");
  } finally {
    button.disabled = false;
  }
}

async function toggleEntity(entity, id) {
  const tables = {
    floor: ["nursing_floors", floors],
    department: ["departments", departments],
    room: ["nursing_rooms", rooms],
    ward: ["wards", wards],
    bed: ["nursing_beds", beds]
  };
  const rows = tables[entity]?.[1] || [];
  const record = rows.find(row => row.id === id);
  if (!record) return;

  if (entity === "bed" && record.is_active && occupiedBedIds.has(record.id)) {
    msg("Bed has an active admission. It cannot be deactivated.", "error");
    return;
  }
  if (!confirm((record.is_active ? "Deactivate " : "Activate ") + entity + "?")) return;

  try {
    await changeNursingStructureStatus({ supabase, profile, entity, id, isActive: !record.is_active });
    await loadRecords();
    msg(entity + " status updated.", "success");
  } catch (error) {
    msg(error?.message || "Unable to update status.", "error");
  }
}

document.querySelectorAll("[data-open-form]").forEach(button => {
  button.addEventListener("click", () => {
    const form = $(button.dataset.openForm);
    if (!form || !canManage) return;
    form.hidden = false;
    form.scrollIntoView({ behavior: "smooth", block: "center" });
  });
});

document.addEventListener("nursync:structure-updated", async () => {
  try {
    const result = await getNursingStructure({ supabase, profile });
    floors = result.floors || [];
    departments = result.departments || [];
    rooms = result.rooms || [];
    wards = result.wards || [];
    beds = result.beds || [];
    occupiedBedIds = new Set(result.occupiedBedIds || []);
    renderAll();
  } catch (error) {
    console.error("Unable to refresh nursing structure after template setup:", error);
  }
});

["floor", "department", "room", "ward", "bed"].forEach(entity => {
  const form = $(entity + "-form");
  if (form) form.addEventListener("submit", event => saveEntity(entity, event));

  const cancel = $("cancel-" + entity);
  if (cancel) cancel.addEventListener("click", () => resetForm(entity));

  {
    const list = $(entity + "-list");
    if (list) list.addEventListener("click", event => {
      const button = event.target.closest("button[data-action]");
      if (!button) return;
      if (button.dataset.action === "edit") editRecord(entity, button.dataset.id);
      else if (button.dataset.action === "toggle") toggleEntity(entity, button.dataset.id);
    });
  }
});

[
  ["floor", "Floors", () => floors.length],
  ["department", "Departments", () => departments.length],
  ["room", "Rooms", () => rooms.length],
  ["ward", "Wards / Units", () => wards.length],
  ["bed", "Beds", () => beds.length]
].forEach(([key, label, count]) => {
  const summary = $("toggle-" + key + "-list");
  if (!summary?.parentElement) return;
  summary.parentElement.addEventListener("toggle", event => {
    summary.textContent = (event.currentTarget.open ? "Hide " : "View ") + label + " (" + count() + ")";
  });
});

async function initialize() {
  try {
    const session = await getSession();
    if (!session) {
      window.location.replace("login.html");
      return;
    }

    profile = await getProfile(session);
    applyRoleSidebar(profile);
    if (!canUseRolePolicy("nursing-structure.page.access", profile)) {
      msg("This workspace is available only to Hospital Admin.", "error");
      window.location.replace("dashboard.html");
      return;
    }
    if (!profile?.hospital_id) throw new Error("Your account is not assigned to a hospital.");

    $("admin-name").textContent = profile.full_name || "User";
    $("admin-role").textContent = String(profile.role || "").replaceAll("_", " ");
    canManage = MANAGE_ROLES.includes(profile.role);
    panelForms();
    if (!canManage) document.body.classList.add("view-only");

    await loadRecords();
    if (!canManage) msg("View-only access.");
  } catch (error) {
    console.error(error);
    msg(error?.message || "Unable to open this module.", "error");
  }
}

/* Only a confirmed sign-out event should force navigation to the login page. */
supabase.auth.onAuthStateChange(event => {
  if (event === "SIGNED_OUT") window.location.replace("login.html");
});

initialize();
