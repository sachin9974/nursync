
/* ==========================================
   NurSync - Nursing Department
   Frontend Demo Only - No Supabase
========================================== */

const $ = (id) => document.getElementById(id);

const tabs = {
  categories: {
    title: "Nursing Categories",
    fields: [
      { key: "name", label: "Category Name", required: true },
      { key: "description", label: "Description" }
    ],
    columns: ["name", "description", "status"]
  },

  units: {
    title: "Wards / Units",
    fields: [
      { key: "name", label: "Ward / Unit Name", required: true },
      { key: "categoryId", label: "Nursing Category", type: "category", required: true },
      { key: "description", label: "Description" }
    ],
    columns: ["name", "categoryId", "description", "status"]
  },

  buildings: {
    title: "Buildings",
    fields: [
      { key: "name", label: "Building / Block Name", required: true }
    ],
    columns: ["name", "status"]
  },

  floors: {
    title: "Floors",
    fields: [
      { key: "name", label: "Floor Name / Number", required: true },
      { key: "buildingId", label: "Building", type: "building", required: true }
    ],
    columns: ["name", "buildingId", "status"]
  },

  rooms: {
    title: "Rooms",
    fields: [
      { key: "name", label: "Room Number / Name", required: true },
      { key: "unitId", label: "Nursing Ward / Unit", type: "unit", required: true },
      { key: "buildingId", label: "Building", type: "building" },
      { key: "floorId", label: "Floor", type: "floor" }
    ],
    columns: ["name", "unitId", "buildingId", "floorId", "status"]
  },

  beds: {
    title: "Beds",
    fields: [
      { key: "name", label: "Bed Number / Name", required: true },
      { key: "roomId", label: "Room", type: "room", required: true },
      { key: "bedType", label: "Bed Type" }
    ],
    columns: ["name", "roomId", "bedType", "status"]
  },

  assignments: {
    title: "Staff Assignments",
    fields: [
      { key: "staffName", label: "Nursing Staff Name", required: true },
      { key: "staffId", label: "Employee ID", required: true },
      { key: "unitId", label: "Ward / Unit", type: "unit", required: true },
      {
        key: "assignmentType",
        label: "Assignment Type",
        type: "choice",
        options: ["Primary", "Additional", "Temporary"]
      },
      { key: "startDate", label: "Assignment Start Date", type: "date" }
    ],
    columns: [
      "staffName",
      "staffId",
      "unitId",
      "assignmentType",
      "startDate",
      "status"
    ]
  }
};

let currentTab = "categories";
let editingId = null;

const data = {
  categories: [
    { id: "c1", name: "Medical Nursing", description: "Medical care units", status: "active" },
    { id: "c2", name: "Surgical Nursing", description: "Surgical care units", status: "active" },
    { id: "c3", name: "Critical Care Nursing", description: "Critical care units", status: "active" },
    { id: "c4", name: "Emergency Nursing", description: "Emergency care units", status: "active" },
    { id: "c5", name: "Other Nursing Units", description: "Other nursing services", status: "active" }
  ],

  units: [
    { id: "u1", name: "Male Medical Ward", categoryId: "c1", description: "Male medical unit", status: "active" },
    { id: "u2", name: "Female Medical Ward", categoryId: "c1", description: "Female medical unit", status: "active" },
    { id: "u3", name: "Surgical Ward", categoryId: "c2", description: "Surgical unit", status: "active" },
    { id: "u4", name: "ICU", categoryId: "c3", description: "Intensive care unit", status: "active" }
  ],

  buildings: [
    { id: "b1", name: "Main Building", status: "active" },
    { id: "b2", name: "Block B", status: "active" }
  ],

  floors: [
    { id: "f1", name: "Ground Floor", buildingId: "b1", status: "active" },
    { id: "f2", name: "First Floor", buildingId: "b1", status: "active" },
    { id: "f3", name: "Second Floor", buildingId: "b2", status: "active" }
  ],

  rooms: [
    { id: "r1", name: "401", unitId: "u1", buildingId: "b1", floorId: "f2", status: "active" },
    { id: "r2", name: "402", unitId: "u1", buildingId: "b1", floorId: "f2", status: "active" },
    { id: "r3", name: "201", unitId: "u4", buildingId: "b2", floorId: "f3", status: "active" }
  ],

  beds: [
    { id: "bd1", name: "401-A", roomId: "r1", bedType: "General", status: "active" },
    { id: "bd2", name: "401-B", roomId: "r1", bedType: "General", status: "active" },
    { id: "bd3", name: "402-A", roomId: "r2", bedType: "General", status: "active" },
    { id: "bd4", name: "201-A", roomId: "r3", bedType: "ICU", status: "active" }
  ],

  assignments: [
    {
      id: "a1",
      staffName: "Demo Nurse",
      staffId: "DEMO-001",
      unitId: "u1",
      assignmentType: "Primary",
      startDate: "2026-12-01",
      status: "active"
    }
  ]
};

// Unique demo record IDs
function makeId() {
  return "rec_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
}

// Safe display text
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

// Convert linked IDs into readable names
function displayValue(key, value) {
  const relation = {
    categoryId: ["categories", "name"],
    unitId: ["units", "name"],
    buildingId: ["buildings", "name"],
    floorId: ["floors", "name"],
    roomId: ["rooms", "name"]
  };

  if (relation[key]) {
    const [table, field] = relation[key];
    const record = data[table].find(item => item.id === value);
    return record ? record[field] : "—";
  }

  return value || "—";
}

// Update summary cards
function updateSummary() {
  $("count-categories").textContent =
    data.categories.filter(x => x.status === "active").length;

  $("count-units").textContent =
    data.units.filter(x => x.status === "active").length;

  $("count-rooms").textContent =
    data.rooms.filter(x => x.status === "active").length;

  $("count-beds").textContent =
    data.beds.filter(x => x.status === "active").length;
}

// Render current table
function renderTable() {
  const config = tabs[currentTab];
  const search = $("record-search").value.toLowerCase();
  const status = $("status-filter").value;

  $("records-head").innerHTML = `
    <tr>
      ${config.columns.map(col =>
        `<th>${escapeHTML(col === "status" ? "Status" : config.fields.find(f => f.key === col)?.label || col)}</th>`
      ).join("")}
      <th>Actions</th>
    </tr>
  `;

  const records = data[currentTab].filter(record => {
    const matchesStatus = status === "all" || record.status === status;

    const searchable = config.columns
      .map(key => displayValue(key, record[key]))
      .join(" ")
      .toLowerCase();

    return matchesStatus && searchable.includes(search);
  });

  $("records-body").innerHTML = records.map(record => `
    <tr>
      ${config.columns.map(key => {
        if (key === "status") {
          return `<td>
            <span class="status-${record.status}">
              ${escapeHTML(record.status)}
            </span>
          </td>`;
        }

        return `<td>${escapeHTML(displayValue(key, record[key]))}</td>`;
      }).join("")}

      <td>
        <button class="action-btn" data-action="edit" data-id="${escapeHTML(record.id)}">
          Edit
        </button>
        <button class="action-btn" data-action="toggle" data-id="${escapeHTML(record.id)}">
          ${record.status === "active" ? "Deactivate" : "Activate"}
        </button>
      </td>
    </tr>
  `).join("");

  $("empty-message").hidden = records.length !== 0;
}

// Change tab
function changeTab(tabName) {
  if (!tabs[tabName]) return;

  currentTab = tabName;
  editingId = null;

  document.querySelectorAll(".tab").forEach(button => {
    button.classList.toggle("active", button.dataset.tab === tabName);
  });

  $("record-search").value = "";
  $("status-filter").value = "all";
  $("add-record-btn").textContent = "+ Add New";

  renderTable();
}

// Build dropdown options
function getOptions(type, record) {
  let options = [];

  if (type === "category") {
    options = data.categories.filter(x => x.status === "active");
  }

  if (type === "unit") {
    options = data.units.filter(x => x.status === "active");
  }

  if (type === "building") {
    options = data.buildings.filter(x => x.status === "active");
  }

  if (type === "floor") {
    options = data.floors.filter(x =>
      x.status === "active" &&
      (!record.buildingId || x.buildingId === record.buildingId)
    );
  }

  if (type === "room") {
    options = data.rooms.filter(x => x.status === "active");
  }

  const selected = record.id || "";

  return options.map(item => `
    <option value="${escapeHTML(item.id)}"
      ${selected === item.id ? "selected" : ""}>
      ${escapeHTML(item.name)}
    </option>
  `).join("");
}

// Create form fields
function buildForm(record = {}) {
  const config = tabs[currentTab];

  $("form-fields").innerHTML = config.fields.map(field => {
    const value = record[field.key] || "";
    let control = "";

    if (field.type === "choice") {
      control = `
        <select name="${field.key}" ${field.required ? "required" : ""}>
          <option value="">Select</option>
          ${field.options.map(option => `
            <option value="${escapeHTML(option)}"
              ${value === option ? "selected" : ""}>
              ${escapeHTML(option)}
            </option>
          `).join("")}
        </select>
      `;
    } else if (field.type && field.type !== "date") {
      control = `
        <select name="${field.key}" ${field.required ? "required" : ""}>
          <option value="">Select ${escapeHTML(field.label)}</option>
          ${getOptions(field.type, {
            id: value,
            buildingId: record.buildingId
          })}
        </select>
      `;
    } else {
      control = `
        <input
          type="${field.type || "text"}"
          name="${field.key}"
          value="${escapeHTML(value)}"
          ${field.required ? "required" : ""}
        >
      `;
    }

    return `
      <div class="form-field">
        <label>${escapeHTML(field.label)}</label>
        ${control}
      </div>
    `;
  }).join("");

  // Update floor list when building changes
  const buildingSelect = $("form-fields").querySelector('[name="buildingId"]');
  const floorSelect = $("form-fields").querySelector('[name="floorId"]');

  if (buildingSelect && floorSelect) {
    buildingSelect.addEventListener("change", () => {
      const oldValue = floorSelect.value;
      const options = getOptions("floor", {
        buildingId: buildingSelect.value
      });

      floorSelect.innerHTML =
        '<option value="">Select Floor</option>' + options;

      if ([...floorSelect.options].some(x => x.value === oldValue)) {
        floorSelect.value = oldValue;
      }
    });
  }
}

// Open add/edit modal
function openModal(record = null) {
  editingId = record ? record.id : null;

  $("modal-title").textContent = record
    ? "Edit " + tabs[currentTab].title
    : "Add " + tabs[currentTab].title;

  $("form-error").textContent = "";

  buildForm(record || {});

  $("record-modal").hidden = false;
}

// Close modal
function closeModal() {
  $("record-modal").hidden = true;
  $("record-form").reset();
  editingId = null;
}

// Save record
function saveRecord(event) {
  event.preventDefault();

  const formData = new FormData($("record-form"));
  const record = {};

  tabs[currentTab].fields.forEach(field => {
    record[field.key] = String(formData.get(field.key) || "").trim();
  });

  const missing = tabs[currentTab].fields.find(field =>
    field.required && !record[field.key]
  );

  if (missing) {
    $("form-error").textContent = missing.label + " is required.";
    return;
  }

  // Check duplicate names within the same collection
  const duplicate = data[currentTab].some(item =>
    item.name &&
    item.name.toLowerCase() === (record.name || "").toLowerCase() &&
    item.id !== editingId
  );

  if (duplicate) {
    $("form-error").textContent = "This name already exists.";
    return;
  }

  if (editingId) {
    const index = data[currentTab].findIndex(x => x.id === editingId);

    if (index !== -1) {
      data[currentTab][index] = {
        ...data[currentTab][index],
        ...record
      };
    }
  } else {
    data[currentTab].push({
      id: makeId(),
      ...record,
      status: "active"
    });
  }

  closeModal();
  renderTable();
  updateSummary();
}

// Edit or activate/deactivate records
function handleTableAction(event) {
  const button = event.target.closest("[data-action]");
  if (!button) return;

  const record = data[currentTab].find(x => x.id === button.dataset.id);
  if (!record) return;

  if (button.dataset.action === "edit") {
    openModal(record);
  }

  if (button.dataset.action === "toggle") {
    record.status = record.status === "active" ? "inactive" : "active";

    renderTable();
    updateSummary();
  }
}

// Event listeners
document.querySelectorAll(".tab").forEach(button => {
  button.addEventListener("click", () => {
    changeTab(button.dataset.tab);
  });
});

$("add-record-btn").addEventListener("click", () => openModal());

$("close-modal-btn").addEventListener("click", closeModal);
$("cancel-modal-btn").addEventListener("click", closeModal);

$("record-form").addEventListener("submit", saveRecord);

$("records-body").addEventListener("click", handleTableAction);

$("record-search").addEventListener("input", renderTable);
$("status-filter").addEventListener("change", renderTable);

// Close modal by clicking outside
$("record-modal").addEventListener("click", event => {
  if (event.target === $("record-modal")) {
    closeModal();
  }
});

// Initial page load
changeTab("categories");
updateSummary();

console.log("NurSync Nursing Department Demo Loaded");

