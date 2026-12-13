
import { supabase } from "./supabase.js";
import { getSession, getProfile, logout } from "./auth.js";

// Page elements
const adminName = document.getElementById("admin-name");
const adminRole = document.getElementById("admin-role");
const logoutButton = document.getElementById("logout-button");

const staffForm = document.getElementById("staff-form");
const employeeId = document.getElementById("employee-id");
const fullName = document.getElementById("full-name");
const qualification = document.getElementById("qualification");
const registrationNumber = document.getElementById("registration-number");
const departmentSelect = document.getElementById("department-id");
const wardSelect = document.getElementById("ward-id");
const employmentStatus = document.getElementById("employment-status");

const saveButton = document.getElementById("save-staff-button");
const messageBox = document.getElementById("staff-message");

const totalStaff = document.getElementById("total-staff");
const activeStaff = document.getElementById("active-staff");
const inactiveStaff = document.getElementById("inactive-staff");

const searchInput = document.getElementById("staff-search");
const filterSelect = document.getElementById("staff-filter");
const tableBody = document.getElementById("staff-table-body");

let currentProfile = null;
let allStaff = [];
let allDepartments = [];
let allWards = [];

function showMessage(message, type) {
  messageBox.textContent = message;
  messageBox.className = `staff-message ${type}`;
}

function clearMessage() {
  messageBox.textContent = "";
  messageBox.className = "staff-message";
}

function addCell(row, value) {
  const cell = document.createElement("td");
  cell.textContent = value || "—";
  row.appendChild(cell);
  return cell;
}

function createOption(value, label) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  return option;
}

// Load departments
async function loadDepartments() {
  const { data, error } = await supabase
    .from("departments")
    .select("id, name")
    .eq("hospital_id", currentProfile.hospital_id)
    .order("name");

  if (error) throw error;

  allDepartments = data || [];

  departmentSelect.replaceChildren(
    createOption("", "Select Department")
  );

  allDepartments.forEach(department => {
    departmentSelect.appendChild(
      createOption(department.id, department.name)
    );
  });
}

// Load wards
async function loadWards() {
  const { data, error } = await supabase
    .from("wards")
    .select("id, ward_name, department_id")
    .eq("hospital_id", currentProfile.hospital_id)
    .order("ward_name");

  if (error) throw error;

  allWards = data || [];
  renderWardOptions();
}

function renderWardOptions() {
  const selectedDepartment = departmentSelect.value;

  const filteredWards = allWards.filter(ward => {
    return !selectedDepartment ||
      ward.department_id === selectedDepartment;
  });

  wardSelect.replaceChildren(
    createOption("", "Select Ward")
  );

  filteredWards.forEach(ward => {
    wardSelect.appendChild(
      createOption(ward.id, ward.ward_name)
    );
  });
}

// Load staff records
async function loadStaff() {
  tableBody.replaceChildren();

  const loadingRow = document.createElement("tr");
  const loadingCell = document.createElement("td");
  loadingCell.colSpan = 8;
  loadingCell.textContent = "Loading records...";
  loadingRow.appendChild(loadingCell);
  tableBody.appendChild(loadingRow);

  try {
    const { data, error } = await supabase
      .from("nursing_staff")
      .select(`
        id,
        employee_id,
        full_name,
        qualification,
        registration_number,
        department_id,
        ward_id,
        employment_status
      `)
      .eq("hospital_id", currentProfile.hospital_id)
      .order("created_at", { ascending: false })
      .limit(1000);

    if (error) throw error;

    allStaff = data || [];
    renderStaff();

  } catch (error) {
    console.error("Staff loading error:", error);

    tableBody.replaceChildren();

    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 8;
    cell.textContent =
      "Unable to load staff records. Check database access and permissions.";

    row.appendChild(cell);
    tableBody.appendChild(row);
  }
}

// Render staff records
function renderStaff() {
  tableBody.replaceChildren();

  const searchTerm = searchInput.value.trim().toLowerCase();
  const selectedStatus = filterSelect.value;

  const filteredStaff = allStaff.filter(staff => {
    const matchesSearch =
      (staff.full_name || "").toLowerCase().includes(searchTerm) ||
      (staff.employee_id || "").toLowerCase().includes(searchTerm) ||
      (staff.registration_number || "").toLowerCase().includes(searchTerm);

    const matchesStatus =
      !selectedStatus ||
      (staff.employment_status || "Active") === selectedStatus;

    return matchesSearch && matchesStatus;
  });

  totalStaff.textContent = allStaff.length;

  activeStaff.textContent = allStaff.filter(
    staff => (staff.employment_status || "Active") === "Active"
  ).length;

  inactiveStaff.textContent = allStaff.filter(
    staff => (staff.employment_status || "Active") === "Inactive"
  ).length;

  if (filteredStaff.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");

    cell.colSpan = 8;
    cell.textContent = "No nursing staff records found.";

    row.appendChild(cell);
    tableBody.appendChild(row);
    return;
  }

  filteredStaff.forEach(staff => {
    const row = document.createElement("tr");

    addCell(row, staff.employee_id);
    addCell(row, staff.full_name);
    addCell(row, staff.qualification);
    addCell(row, staff.registration_number);

    const department = allDepartments.find(
      item => item.id === staff.department_id
    );

    const ward = allWards.find(
      item => item.id === staff.ward_id
    );

    addCell(row, department?.name || "—");
    addCell(row, ward?.ward_name || "—");

    const statusCell = addCell(
      row,
      staff.employment_status || "Active"
    );

    const actionCell = document.createElement("td");

    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.textContent = "Edit";
    editButton.addEventListener("click", () => editStaff(staff));

    actionCell.appendChild(editButton);

    row.appendChild(actionCell);
    tableBody.appendChild(row);
  });
}

// Register staff
staffForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentProfile) return;

  const staffData = {
    hospital_id: currentProfile.hospital_id,
    employee_id: employeeId.value.trim(),
    full_name: fullName.value.trim(),
    qualification: qualification.value.trim() || null,
    registration_number: registrationNumber.value.trim() || null,
    department_id: departmentSelect.value || null,
    ward_id: wardSelect.value || null,
    employment_status: employmentStatus.value
  };

  if (!staffData.employee_id || !staffData.full_name) {
    showMessage("Employee ID and Full Name are required.", "error");
    return;
  }

  saveButton.disabled = true;
  saveButton.textContent = "Saving...";

  try {
    if (staffForm.dataset.editId) {
      const { error } = await supabase
        .from("nursing_staff")
        .update(staffData)
        .eq("id", staffForm.dataset.editId)
        .eq("hospital_id", currentProfile.hospital_id);

      if (error) throw error;

      showMessage("Nursing staff updated successfully.", "success");

    } else {
      const { error } = await supabase
        .from("nursing_staff")
        .insert(staffData);

      if (error) throw error;

      showMessage("Nursing staff registered successfully.", "success");
    }

    staffForm.reset();
    delete staffForm.dataset.editId;
    saveButton.textContent = "Register Staff";

    await loadStaff();

  } catch (error) {
    console.error("Staff save error:", error);

    showMessage(
      "Unable to save staff. Check database permissions and employee ID.",
      "error"
    );

  } finally {
    saveButton.disabled = false;
    if (!staffForm.dataset.editId) {
      saveButton.textContent = "Register Staff";
    }
  }
});

// Edit staff
function editStaff(staff) {
  staffForm.dataset.editId = staff.id;

  employeeId.value = staff.employee_id || "";
  fullName.value = staff.full_name || "";
  qualification.value = staff.qualification || "";
  registrationNumber.value = staff.registration_number || "";

  departmentSelect.value = staff.department_id || "";
  renderWardOptions();

  wardSelect.value = staff.ward_id || "";
  employmentStatus.value = staff.employment_status || "Active";

  saveButton.textContent = "Update Staff";

  clearMessage();

  staffForm.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

// Department change updates ward list
departmentSelect.addEventListener("change", () => {
  renderWardOptions();
});

// Search and filter
searchInput.addEventListener("input", renderStaff);
filterSelect.addEventListener("change", renderStaff);

// Clear form
staffForm.addEventListener("reset", () => {
  delete staffForm.dataset.editId;
  clearMessage();

  saveButton.textContent = "Register Staff";

  setTimeout(renderWardOptions, 0);
});

// Logout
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

// Protect page and initialize
async function initializeStaffPage() {
  try {
    const session = await getSession();

    if (!session) {
      window.location.replace("login.html");
      return;
    }

    const profile = await getProfile();

    if (!profile || profile.role !== "super_admin") {
      await logout();
      window.location.replace("login.html");
      return;
    }

    if (!profile.hospital_id) {
      throw new Error("Hospital account is not configured.");
    }

    currentProfile = profile;

    adminName.textContent = profile.full_name || "Super Admin";
    adminRole.textContent = "Super Administrator";

    await Promise.all([
      loadDepartments(),
      loadWards()
    ]);

    await loadStaff();

  } catch (error) {
    console.error("Staff page initialization error:", error);

    await logout().catch(() => {});
    window.location.replace("login.html");
  }
}

initializeStaffPage();
