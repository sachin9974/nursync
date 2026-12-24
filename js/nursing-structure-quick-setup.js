import { supabase } from "./core/supabase.js";
import { getSession, getProfile } from "./core/auth.js";
import { getNursingStructure, saveNursingStructure } from "./application/use-cases/nursing-structure-workflows.js";

const $ = id => document.getElementById(id);
const DEPARTMENT_CATALOG = {
  general: [
    "Emergency", "General Medicine", "General Surgery", "Obstetrics & Gynaecology",
    "Paediatrics", "Orthopaedics", "ICU", "NICU", "PICU", "Operation Theatre",
    "Labour Room", "Post-operative", "Radiology", "Laboratory", "Dialysis",
    "Pharmacy", "Blood Bank", "Isolation", "Casualty"
  ],
  multispeciality: [
    "Emergency", "General Medicine", "General Surgery", "Cardiology", "Neurology",
    "Neurosurgery", "Nephrology", "Urology", "Gastroenterology", "Pulmonology",
    "Oncology", "Obstetrics & Gynaecology", "Paediatrics", "Orthopaedics",
    "ICU", "CCU", "NICU", "PICU", "Operation Theatre", "Labour Room",
    "Dialysis", "Radiology", "Laboratory", "Blood Bank", "Rehabilitation",
    "Isolation"
  ],
  superspeciality: [
    "Emergency", "Cardiology", "Cardiothoracic Surgery", "Neurology",
    "Neurosurgery", "Nephrology", "Urology", "Gastroenterology",
    "Gastrointestinal Surgery", "Medical Oncology", "Surgical Oncology",
    "Radiation Oncology", "Organ Transplant", "Critical Care", "ICU",
    "CCU", "NICU", "PICU", "SICU", "MICU", "Operation Theatre",
    "Cath Lab", "Endoscopy", "Dialysis", "Radiology", "Laboratory",
    "Blood Bank", "Rehabilitation", "Isolation"
  ]
};

const WARD_CATALOG = {
  "Emergency": ["Emergency Ward", "Observation Unit", "Triage Unit", "Resuscitation Unit"],
  "General Medicine": ["Male Medical Ward", "Female Medical Ward", "Medical Step-down Unit"],
  "General Surgery": ["Male Surgical Ward", "Female Surgical Ward", "Post-operative Ward"],
  "Obstetrics & Gynaecology": ["Antenatal Ward", "Postnatal Ward", "Gynaecology Ward"],
  "Paediatrics": ["Paediatric Ward", "Paediatric Observation Unit"],
  "Orthopaedics": ["Orthopaedic Ward", "Post-operative Orthopaedic Unit"],
  "ICU": ["Medical ICU", "Surgical ICU", "Isolation ICU"],
  "CCU": ["Coronary Care Unit", "Cardiac Step-down Unit"],
  "NICU": ["Neonatal ICU", "Neonatal Step-down Unit"],
  "PICU": ["Paediatric ICU", "Paediatric High Dependency Unit"],
  "Operation Theatre": ["Main OT", "Minor OT", "Recovery Room"],
  "Labour Room": ["Labour Room", "Pre-labour Unit", "Post-delivery Observation"],
  "Cardiology": ["Cardiac Ward", "Cardiac Step-down Unit", "Telemetry Unit"],
  "Neurology": ["Neurology Ward", "Stroke Unit"],
  "Neurosurgery": ["Neurosurgery Ward", "Neuro High Dependency Unit"],
  "Nephrology": ["Nephrology Ward", "Renal Step-down Unit"],
  "Urology": ["Urology Ward", "Urology Post-operative Unit"],
  "Gastroenterology": ["Gastroenterology Ward", "Endoscopy Recovery Unit"],
  "Pulmonology": ["Respiratory Ward", "Pulmonary High Dependency Unit"],
  "Oncology": ["Oncology Ward", "Chemotherapy Day-care Unit"],
  "Medical Oncology": ["Medical Oncology Ward", "Chemotherapy Day-care Unit"],
  "Surgical Oncology": ["Surgical Oncology Ward", "Oncology Recovery Unit"],
  "Radiation Oncology": ["Radiation Oncology Ward", "Radiotherapy Day-care Unit"],
  "Critical Care": ["Critical Care Unit", "High Dependency Unit"],
  "SICU": ["Surgical ICU", "Post-operative ICU"],
  "MICU": ["Medical ICU", "Medical High Dependency Unit"],
  "Cath Lab": ["Cath Lab Recovery", "Cardiac Observation Unit"],
  "Dialysis": ["Dialysis Unit", "Dialysis Observation Unit"],
  "Radiology": ["Imaging Day-care Unit", "Radiology Observation"],
  "Rehabilitation": ["Rehabilitation Ward", "Physiotherapy Unit"],
  "Isolation": ["Isolation Ward", "Infectious Disease Unit"],
  "Blood Bank": ["Blood Component Unit", "Donor Observation Unit"],
  "Laboratory": ["Specimen Collection Unit", "Laboratory Observation"]
};
const DEFAULT_WARDS = ["General Ward", "Male Ward", "Female Ward", "Observation Unit"];

let profile = null;
let floors = [];
let departments = [];
let rooms = [];
let wards = [];
let departmentSelection = new Set();
let wardSelection = new Set();
let busy = false;

function showMessage(message, type = "") {
  const target = $("page-message");
  if (!target) return;
  target.textContent = message;
  target.className = ("department-message " + type).trim();
}
function norm(value) { return String(value || "").trim().toLocaleLowerCase(); }
function active(rows) { return rows.filter(row => row.is_active); }
function makeCheckboxList(container, names, selected, existingNames, prefix) {
  container.replaceChildren();
  const available = names.filter(name => !existingNames.has(norm(name)));
  if (!available.length) {
    const p = document.createElement("p");
    p.className = "suggestion-empty";
    p.textContent = "All suggested items are already added.";
    container.append(p);
    return;
  }
  available.forEach((name, index) => {
    const label = document.createElement("label");
    label.className = "suggestion-option";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = name;
    input.id = prefix + "-" + index;
    input.checked = selected.has(name);
    input.addEventListener("change", () => {
      if (input.checked) selected.add(name);
      else selected.delete(name);
    });
    const span = document.createElement("span");
    span.textContent = name;
    label.append(input, span);
    container.append(label);
  });
}
function selectedNames(container) {
  return [...container.querySelectorAll('input[type="checkbox"]:checked')].map(input => input.value);
}
function selectAll(container, selected, shouldSelect) {
  container.querySelectorAll('input[type="checkbox"]').forEach(input => {
    input.checked = shouldSelect;
    if (shouldSelect) selected.add(input.value);
    else selected.delete(input.value);
  });
}
function fillSelect(select, placeholder, rows, label) {
  select.replaceChildren(new Option(placeholder, ""));
  active(rows).forEach(row => select.add(new Option(label(row), row.id)));
}
function refreshDepartmentSuggestions() {
  const type = $("hospital-type").value;
  const floorId = $("quick-department-floor").value;
  const existing = new Set(active(departments).filter(row => !floorId || row.floor_id === floorId).map(row => norm(row.name)));
  const names = DEPARTMENT_CATALOG[type] || [];
  departmentSelection = new Set([...departmentSelection].filter(name => names.includes(name)));
  makeCheckboxList($("department-suggestions"), names, departmentSelection, existing, "dept");
}
function refreshWardSuggestions() {
  const departmentId = $("quick-ward-department").value;
  const department = departments.find(row => row.id === departmentId);
  const roomSelect = $("quick-ward-room");
  const availableRooms = department ? active(rooms).filter(row => row.department_id === department.id) : [];
  fillSelect(roomSelect, department ? "Select room" : "Select department first", availableRooms, row => row.name);
  roomSelect.disabled = !department || !availableRooms.length;
  const roomId = roomSelect.value;
  const existing = new Set(active(wards).filter(row => !roomId || row.room_id === roomId).map(row => norm(row.ward_name)));
  const names = department ? (WARD_CATALOG[department.name] || DEFAULT_WARDS) : [];
  wardSelection = new Set([...wardSelection].filter(name => names.includes(name)));
  makeCheckboxList($("ward-suggestions"), names, wardSelection, existing, "ward");
}
async function loadQuickSetupData() {
  const session = await getSession();
  if (!session) return;
  profile = await getProfile(session);
  const canManage = ["hospital_admin", "nursing_superintendent", "deputy_superintendent", "assistant_nursing_superintendent"].includes(profile?.role);
  if (!canManage) {
    $("department-quick-form").hidden = true;
    $("ward-quick-form").hidden = true;
    return;
  }
  const data = await getNursingStructure({ supabase, profile });
  floors = data.floors || [];
  departments = data.departments || [];
  rooms = data.rooms || [];
  wards = data.wards || [];
  fillSelect($("quick-department-floor"), "Select floor", floors, row => row.name);
  fillSelect($("quick-ward-department"), "Select department", departments, row => row.name);
  refreshDepartmentSuggestions();
  refreshWardSuggestions();
}
function addCustom(input, selection, container, existingRows, key) {
  const name = input.value.trim();
  if (!name) { showMessage("Enter a name first.", "error"); return; }
  if (existingRows.some(row => row.is_active && norm(row[key]) === norm(name))) {
    showMessage("This item is already added.", "error");
    return;
  }
  selection.add(name);
  input.value = "";
  const custom = document.createElement("label");
  custom.className = "suggestion-option custom-suggestion";
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = true;
  checkbox.value = name;
  checkbox.addEventListener("change", () => {
    if (checkbox.checked) selection.add(name);
    else selection.delete(name);
  });
  const span = document.createElement("span");
  span.textContent = name + " (Custom)";
  custom.append(checkbox, span);
  container.append(custom);
}
async function saveDepartments() {
  if (busy) return;
  const floorId = $("quick-department-floor").value;
  const names = selectedNames($("department-suggestions"));
  if (!floorId) { showMessage("Select a floor for these departments.", "error"); return; }
  if (!names.length) { showMessage("Select at least one department.", "error"); return; }
  const floor = floors.find(row => row.id === floorId && row.is_active);
  if (!floor) { showMessage("Selected floor is not available.", "error"); return; }
  busy = true;
  $("save-department-selection").disabled = true;
  let added = 0, skipped = 0;
  try {
    for (const name of names) {
      if (departments.some(row => row.is_active && row.floor_id === floorId && norm(row.name) === norm(name))) { skipped++; continue; }
      await saveNursingStructure({
        supabase, profile, entity: "department", id: null,
        payload: { hospital_id: profile.hospital_id, floor_id: floorId, name, description: null }
      });
      added++;
    }
    const data = await getNursingStructure({ supabase, profile });
    floors = data.floors || []; departments = data.departments || []; rooms = data.rooms || []; wards = data.wards || [];
    fillSelect($("quick-department-floor"), "Select floor", floors, row => row.name);
    fillSelect($("quick-ward-department"), "Select department", departments, row => row.name);
    departmentSelection.clear();
    refreshDepartmentSuggestions();
    refreshWardSuggestions();
    showMessage(added + " department(s) added" + (skipped ? "; " + skipped + " already existed." : "."), "success");
  } catch (error) {
    console.error("Department bulk setup failed:", error);
    showMessage(error?.message || "Unable to save selected departments.", "error");
  } finally {
    busy = false;
    $("save-department-selection").disabled = false;
  }
}
async function saveWards() {
  if (busy) return;
  const departmentId = $("quick-ward-department").value;
  const roomId = $("quick-ward-room").value;
  const names = selectedNames($("ward-suggestions"));
  const department = departments.find(row => row.id === departmentId && row.is_active);
  const room = rooms.find(row => row.id === roomId && row.is_active && row.department_id === departmentId);
  if (!department) { showMessage("Select a valid department.", "error"); return; }
  if (!room) { showMessage("Select a room belonging to this department. Add a room first if required.", "error"); return; }
  if (!names.length) { showMessage("Select at least one ward / unit.", "error"); return; }
  busy = true;
  $("save-ward-selection").disabled = true;
  let added = 0, skipped = 0;
  try {
    for (const name of names) {
      if (wards.some(row => row.is_active && row.room_id === roomId && norm(row.ward_name) === norm(name))) { skipped++; continue; }
      await saveNursingStructure({
        supabase, profile, entity: "ward", id: null,
        payload: {
          hospital_id: profile.hospital_id, room_id: room.id,
          department_id: department.id, ward_name: name,
          bed_capacity: 0, description: null
        }
      });
      added++;
    }
    const data = await getNursingStructure({ supabase, profile });
    floors = data.floors || []; departments = data.departments || []; rooms = data.rooms || []; wards = data.wards || [];
    fillSelect($("quick-ward-department"), "Select department", departments, row => row.name);
    $("quick-ward-department").value = departmentId;
    refreshWardSuggestions();
    wardSelection.clear();
    showMessage(added + " ward(s) / unit(s) added" + (skipped ? "; " + skipped + " already existed." : "."), "success");
  } catch (error) {
    console.error("Ward bulk setup failed:", error);
    showMessage(error?.message || "Unable to save selected wards.", "error");
  } finally {
    busy = false;
    $("save-ward-selection").disabled = false;
  }
}

$("hospital-type").addEventListener("change", () => { departmentSelection.clear(); refreshDepartmentSuggestions(); });
$("quick-department-floor").addEventListener("change", refreshDepartmentSuggestions);
$("department-select-all").addEventListener("click", () => selectAll($("department-suggestions"), departmentSelection, true));
$("department-clear-all").addEventListener("click", () => selectAll($("department-suggestions"), departmentSelection, false));
$("add-custom-department").addEventListener("click", () => addCustom($("custom-department"), departmentSelection, $("department-suggestions"), departments.filter(row => row.floor_id === $("quick-department-floor").value), "name"));
$("save-department-selection").addEventListener("click", saveDepartments);
$("quick-ward-department").addEventListener("change", () => { wardSelection.clear(); refreshWardSuggestions(); });
$("quick-ward-room").addEventListener("change", refreshWardSuggestions);
$("ward-select-all").addEventListener("click", () => selectAll($("ward-suggestions"), wardSelection, true));
$("ward-clear-all").addEventListener("click", () => selectAll($("ward-suggestions"), wardSelection, false));
$("add-custom-ward").addEventListener("click", () => addCustom($("custom-ward"), wardSelection, $("ward-suggestions"), wards.filter(row => row.room_id === $("quick-ward-room").value), "ward_name"));
$("save-ward-selection").addEventListener("click", saveWards);

loadQuickSetupData().catch(error => {
  console.error("Quick setup initialization failed:", error);
  showMessage(error?.message || "Unable to load quick setup.", "error");
});
