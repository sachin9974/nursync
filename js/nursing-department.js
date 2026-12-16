
import { supabase } from "./supabase.js";
import { getSession, getProfile } from "./auth.js";

const $ = (id) => document.getElementById(id);

const ALLOWED_ROLES = [
  "super_admin",
  "hospital_admin",
  "nursing_superintendent",
  "deputy_superintendent",
  "nursing_supervisor"
];

let session = null;
let profile = null;
let hospitalId = null;

const data = {
  categories: [],
  wards: [],
  buildings: [],
  floors: [],
  rooms: [],
  beds: [],
  assignments: [],
  staff: []
};

const tables = {
  categories: "departments",
  wards: "wards",
  buildings: "nursing_buildings",
  floors: "nursing_floors",
  rooms: "nursing_rooms",
  beds: "nursing_beds",
  assignments: "nursing_staff_ward_assignments"
};

const today = () => new Date().toISOString().slice(0, 10);

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function showMessage(message, type = "success") {
  const box = $("pageMessage");
  box.textContent = message;
  box.className = `message show ${type}`;
}

function clearMessage() {
  const box = $("pageMessage");
  box.textContent = "";
  box.className = "message";
}

function showError(error, context = "Operation failed") {
  console.error(context, error);
  showMessage(`${context}: ${error.message || "Please try again."}`, "error");
}

function setOptions(id, rows, labelField, placeholder, valueField = "id") {
  const select = $(id);
  if (!select) return;

  const currentValue = select.value;

  select.innerHTML =
    `<option value="">${escapeHTML(placeholder)}</option>` +
    rows.map(row => `
      <option value="${escapeHTML(row[valueField])}">
        ${escapeHTML(row[labelField])}
      </option>
    `).join("");

  if (rows.some(row => String(row[valueField]) === currentValue)) {
    select.value = currentValue;
  }
}

function active(rows) {
  return rows.filter(row => row.is_active === true);
}

function findName(rows, id, field = "name") {
  return rows.find(row => row.id === id)?.[field] || "—";
}

function renderList(elementId, rows, title, details, tableKey) {
  const container = $(elementId);

  if (!rows.length) {
    container.innerHTML = `<div class="empty-state">No records found. Use the Add button to create one.</div>`;
    return;
  }

  container.innerHTML = rows.map(row => {
    const isActive = row.is_active === true;

    return `
      <article class="data-card">
        <div>
          <h4>${escapeHTML(title(row))}</h4>
          ${details(row).map(line => `
            <p>${escapeHTML(line)}</p>
          `).join("")}
          <span class="status ${isActive ? "" : "inactive"}">
            ${isActive ? "Active" : "Inactive"}
          </span>
        </div>

        <div class="card-actions">
          <button
            class="small-btn ${isActive ? "danger" : ""}"
            data-toggle="${tableKey}"
            data-id="${escapeHTML(row.id)}"
            type="button">
            ${isActive ? "Deactivate" : "Activate"}
          </button>
        </div>
      </article>
    `;
  }).join("");
}

function renderAll() {
  renderList(
    "categoriesList",
    data.categories,
    row => row.name,
    row => [row.description || "No description"],
    "categories"
  );

  renderList(
    "wardsList",
    data.wards,
    row => row.ward_name,
    row => [
      `Category: ${findName(data.categories, row.department_id)}`,
      row.description || "No description"
    ],
    "wards"
  );

  renderList(
    "buildingsList",
    data.buildings,
    row => row.name,
    row => [row.description || "No description"],
    "buildings"
  );

  renderList(
    "floorsList",
    data.floors,
    row => row.name,
    row => [
      `Building: ${findName(data.buildings, row.building_id)}`
    ],
    "floors"
  );

  renderList(
    "roomsList",
    data.rooms,
    row => row.name,
    row => [
      `Ward: ${findName(data.wards, row.ward_id, "ward_name")}`,
      `Building: ${findName(data.buildings, row.building_id)}`,
      `Floor: ${findName(data.floors, row.floor_id)}`,
      row.description || "No description"
    ],
    "rooms"
  );

  renderList(
    "bedsList",
    data.beds,
    row => row.bed_name,
    row => [
      `Room: ${findName(data.rooms, row.room_id)}`,
      `Bed type: ${row.bed_type || "Not specified"}`
    ],
    "beds"
  );

  renderList(
    "assignmentsList",
    data.assignments,
    row => {
      const staff = data.staff.find(x => x.id === row.nursing_staff_id);
      return staff
        ? `${staff.full_name} (${staff.employee_id || "No ID"})`
        : "Nursing staff";
    },
    row => [
      `Ward: ${findName(data.wards, row.ward_id, "ward_name")}`,
      `Type: ${row.assignment_type}`,
      `From: ${row.effective_from}`,
      row.effective_to ? `To: ${row.effective_to}` : "Currently assigned",
      row.notes || ""
    ],
    "assignments"
  );
}

function refreshDropdowns() {
  setOptions(
    "wardCategory",
    active(data.categories),
    "name",
    "Select nursing category"
  );

  setOptions(
    "floorBuilding",
    active(data.buildings),
    "name",
    "No building selected"
  );

  setOptions(
    "roomWard",
    active(data.wards),
    "ward_name",
    "Select ward / unit"
  );

  setOptions(
    "roomBuilding",
    active(data.buildings),
    "name",
    "No building selected"
  );

  setOptions(
    "roomFloor",
    active(data.floors),
    "name",
    "No floor selected"
  );

  setOptions(
    "bedRoom",
    active(data.rooms),
    "name",
    "Select room"
  );

  const availableStaff = data.staff.filter(
    row => row.employment_status === "active"
  );

  const staffSelect = $("assignmentStaff");

  if (staffSelect) {
    staffSelect.innerHTML =
      '<option value="">Select nursing staff</option>' +
      availableStaff.map(row => `
        <option value="${escapeHTML(row.id)}">
          ${escapeHTML(row.full_name)}
          (${escapeHTML(row.employee_id || "No ID")})
        </option>
      `).join("");
  }

  setOptions(
    "assignmentWard",
    active(data.wards),
    "ward_name",
    "Select ward / unit"
  );
}

async function loadTable(key, columns = "*") {
  const { data: rows, error } = await supabase
    .from(tables[key])
    .select(columns)
    .eq("hospital_id", hospitalId)
    .order("created_at", { ascending: false });

  if (error) throw error;

  data[key] = rows || [];
}

async function loadStaff() {
  const { data: rows, error } = await supabase
    .from("nursing_staff")
    .select("id, employee_id, full_name, employment_status")
    .eq("hospital_id", hospitalId)
    .order("full_name");

  if (error) throw error;

  data.staff = rows || [];
}

async function loadAll() {
  clearMessage();

  try {
    await Promise.all([
      loadTable("categories"),
      loadTable("wards"),
      loadTable("buildings"),
      loadTable("floors"),
      loadTable("rooms"),
      loadTable("beds"),
      loadTable("assignments"),
      loadStaff()
    ]);

    refreshDropdowns();
    renderAll();

    showMessage("Nursing department data loaded successfully.");
  } catch (error) {
    showError(error, "Unable to load nursing department data");
  }
}

function openForm(formId) {
  const form = $(formId);
  if (!form) return;

  form.classList.remove("hidden");
  form.scrollIntoView({ behavior: "smooth", block: "center" });
}

function closeForm(form) {
  form.reset();
  form.classList.add("hidden");
}

async function insertRecord(tableKey, payload) {
  const { error } = await supabase
    .from(tables[tableKey])
    .insert({
      ...payload,
      hospital_id: hospitalId
    });

  if (error) throw error;

  await loadAll();
  showMessage("Record saved successfully.");
}

function formPayload(form) {
  return Object.fromEntries(
    new FormData(form).entries()
  );
}

function optional(value) {
  return value?.trim() || null;
}

async function handleCategory(form) {
  const values = formPayload(form);

  await insertRecord("categories", {
    name: values.name.trim(),
    description: optional(values.description),
    is_active: true
  });
}

async function handleWard(form) {
  const values = formPayload(form);

  await insertRecord("wards", {
    ward_name: values.ward_name.trim(),
    department_id: values.department_id,
    description: optional(values.description),
    is_active: true
  });
}

async function handleBuilding(form) {
  const values = formPayload(form);

  await insertRecord("buildings", {
    name: values.name.trim(),
    description: optional(values.description),
    is_active: true
  });
}

async function handleFloor(form) {
  const values = formPayload(form);

  await insertRecord("floors", {
    name: values.name.trim(),
    building_id: optional(values.building_id),
    is_active: true
  });
}

async function handleRoom(form) {
  const values = formPayload(form);

  const floorId = optional(values.floor_id);
  let buildingId = optional(values.building_id);

  if (floorId) {
    const selectedFloor = data.floors.find(
      row => row.id === floorId
    );

    if (!selectedFloor) {
      throw new Error("Selected floor was not found.");
    }

    if (
      selectedFloor.building_id &&
      buildingId !== selectedFloor.building_id
    ) {
      throw new Error("Select the building linked to this floor.");
    }

    buildingId = selectedFloor.building_id;
  }

  await insertRecord("rooms", {
    name: values.name.trim(),
    ward_id: values.ward_id,
    building_id: buildingId,
    floor_id: floorId,
    description: optional(values.description),
    is_active: true
  });
}

async function handleBed(form) {
  const values = formPayload(form);

  await insertRecord("beds", {
    bed_name: values.bed_name.trim(),
    room_id: values.room_id,
    bed_type: optional(values.bed_type),
    is_active: true
  });
}

async function handleAssignment(form) {
  const values = formPayload(form);

  const staff = data.staff.find(
    row => row.id === values.nursing_staff_id
  );

  if (!staff || staff.employment_status !== "active") {
    throw new Error("Select an active nursing staff member.");
  }

  await insertRecord("assignments", {
    nursing_staff_id: values.nursing_staff_id,
    ward_id: values.ward_id,
    assignment_type: values.assignment_type,
    effective_from: values.effective_from || today(),
    notes: optional(values.notes),
    assigned_by: session.user.id,
    is_active: true
  });
}

const formHandlers = {
  categoryForm: handleCategory,
  wardForm: handleWard,
  buildingForm: handleBuilding,
  floorForm: handleFloor,
  roomForm: handleRoom,
  bedForm: handleBed,
  assignmentForm: handleAssignment
};

async function handleFormSubmit(event) {
  const form = event.target;

  if (!formHandlers[form.id]) return;

  event.preventDefault();
  clearMessage();

  const submitButton = form.querySelector(
    'button[type="submit"]'
  );

  if (submitButton) submitButton.disabled = true;

  try {
    await formHandlers[form.id](form);
    closeForm(form);
  } catch (error) {
    showError(error, "Unable to save record");
  } finally {
    if (submitButton) submitButton.disabled = false;
  }
}

async function toggleRecord(tableKey, id) {
  const record = data[tableKey].find(row => row.id === id);

  if (!record) return;

  const nextStatus = !record.is_active;

  if (
    !confirm(
      nextStatus
        ? "Activate this record?"
        : "Deactivate this record? Existing records will be preserved."
    )
  ) return;

  clearMessage();

  const updateValues = {
    is_active: nextStatus
  };

  if (tableKey === "assignments") {
    updateValues.effective_to = nextStatus ? null : today();
  }

  const { error } = await supabase
    .from(tables[tableKey])
    .update(updateValues)
    .eq("id", id)
    .eq("hospital_id", hospitalId);

  if (error) {
    showError(error, "Unable to update record");
    return;
  }

  await loadAll();
  showMessage("Record status updated successfully.");
}

function setupEvents() {
  document.querySelectorAll(".tab").forEach(button => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach(tab => {
        tab.classList.toggle(
          "active",
          tab === button
        );
      });

      document.querySelectorAll(".tab-panel").forEach(panel => {
        panel.classList.toggle(
          "active",
          panel.id === button.dataset.tab
        );
      });

      clearMessage();
    });
  });

  document.querySelectorAll("[data-open-form]").forEach(button => {
    button.addEventListener("click", () => {
      openForm(button.dataset.openForm);
    });
  });

  document.querySelectorAll("[data-close-form]").forEach(button => {
    button.addEventListener("click", () => {
      closeForm(button.closest("form"));
    });
  });

  Object.keys(formHandlers).forEach(formId => {
    $(formId).addEventListener("submit", handleFormSubmit);
  });

  document.addEventListener("click", async event => {
    const button = event.target.closest("[data-toggle]");
    if (!button) return;

    button.disabled = true;

    try {
      await toggleRecord(
        button.dataset.toggle,
        button.dataset.id
      );
    } finally {
      button.disabled = false;
    }
  });

  $("roomFloor").addEventListener("change", () => {
    const floor = data.floors.find(
      row => row.id === $("roomFloor").value
    );

    if (floor?.building_id) {
      $("roomBuilding").value = floor.building_id;
    }
  });

  $("roomBuilding").addEventListener("change", () => {
    const buildingId = $("roomBuilding").value;

    const floors = active(data.floors).filter(
      row => !row.building_id || row.building_id === buildingId
    );

    setOptions(
      "roomFloor",
      floors,
      "name",
      "No floor selected"
    );
  });

  $("floorBuilding").addEventListener("change", () => {
    clearMessage();
  });
}

async function initialize() {
  try {
    session = await getSession();

    if (!session) {
      window.location.href = "login.html";
      return;
    }

    profile = await getProfile();

    if (!ALLOWED_ROLES.includes(profile.role)) {
      showMessage(
        "You do not have permission to manage nursing departments.",
        "error"
      );
      return;
    }

    hospitalId = profile.hospital_id;

    if (!hospitalId) {
      throw new Error("Your account is not linked to a hospital.");
    }

    setupEvents();
    await loadAll();

  } catch (error) {
    console.error("Nursing Department initialization failed:", error);

    if (error.message === "NO_ACTIVE_SESSION") {
      window.location.href = "login.html";
      return;
    }

    showError(error, "Unable to open Nursing Department");
  }
}

initialize();
