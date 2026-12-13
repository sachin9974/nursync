
import { supabase } from "./supabase.js";
import { getSession, getProfile, logout } from "./auth.js";

// ==========================================
// NURSYNC - STAFF PROFILE MANAGEMENT
// ==========================================

const $ = id => document.getElementById(id);

const adminName = $("admin-name");
const adminRole = $("admin-role");
const logoutButton = $("logout-button");

const staffForm = $("staff-form");
const saveButton = $("save-staff-button");
const messageBox = $("staff-message");

const departmentSelect = $("department-id");
const wardSelect = $("ward-id");

const totalStaff = $("total-staff");
const activeStaff = $("active-staff");
const inactiveStaff = $("inactive-staff");

const searchInput = $("staff-search");
const filterSelect = $("staff-filter");
const tableBody = $("staff-table-body");

const managerRoles = [
    "super_admin",
    "hospital_admin",
    "nursing_superintendent",
    "deputy_superintendent",
    "nursing_supervisor"
];

let currentProfile = null;
let allStaff = [];
let allDepartments = [];
let allWards = [];

const fieldIds = [
    "employee-id",
    "full-name",
    "date-of-birth",
    "gender",
    "blood-group",
    "mobile-number",
    "email",
    "address",
    "qualification",
    "experience-years",
    "registration-number",
    "registration-authority",
    "registration-expiry-date",
    "designation",
    "joining-date",
    "employment-type",
    "emergency-contact-name",
    "emergency-contact-relationship",
    "emergency-contact-number",
    "profile-photo-url"
];

function value(id) {
    return $(id)?.value?.trim() || "";
}

function showMessage(message, type = "info") {
    if (!messageBox) return;

    messageBox.textContent = message;
    messageBox.className = `staff-message ${type}`;
}

function clearMessage() {
    if (!messageBox) return;

    messageBox.textContent = "";
    messageBox.className = "staff-message";
}

function addCell(row, content) {
    const cell = document.createElement("td");
    cell.textContent = content ?? "—";
    row.appendChild(cell);
    return cell;
}

function createOption(value, label) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    return option;
}

function formatStatus(status) {
    const labels = {
        active: "Active",
        inactive: "Inactive",
        on_leave: "On Leave",
        left: "Left Hospital",
        retired: "Retired"
    };

    return labels[status] || status || "Active";
}

function normalizeStatus(status) {
    const value = (status || "active").toLowerCase().trim();

    const aliases = {
        "on leave": "on_leave",
        "left hospital": "left"
    };

    return aliases[value] || value;
}

// ==========================================
// DEPARTMENTS
// ==========================================

async function loadDepartments() {
    const { data, error } = await supabase
        .from("departments")
        .select("id, name")
        .eq("hospital_id", currentProfile.hospital_id)
        .order("name");

    if (error) throw error;

    allDepartments = data || [];

    if (!departmentSelect) return;

    departmentSelect.replaceChildren(
        createOption("", "Select Department")
    );

    allDepartments.forEach(department => {
        departmentSelect.appendChild(
            createOption(department.id, department.name)
        );
    });
}

// ==========================================
// WARDS
// ==========================================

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
    if (!wardSelect) return;

    const selectedDepartment = departmentSelect?.value || "";

    const filtered = allWards.filter(ward =>
        !selectedDepartment ||
        ward.department_id === selectedDepartment
    );

    wardSelect.replaceChildren(
        createOption("", "Select Ward")
    );

    filtered.forEach(ward => {
        wardSelect.appendChild(
            createOption(ward.id, ward.ward_name)
        );
    });
}

// ==========================================
// STAFF RECORDS
// ==========================================

async function loadStaff() {
    if (tableBody) {
        tableBody.replaceChildren();

        const row = document.createElement("tr");
        const cell = document.createElement("td");

        cell.colSpan = 8;
        cell.textContent = "Loading staff records...";

        row.appendChild(cell);
        tableBody.appendChild(row);
    }

    const { data, error } = await supabase
        .from("nursing_staff")
        .select(`
            id,
            employee_id,
            full_name,
            date_of_birth,
            gender,
            blood_group,
            mobile_number,
            email,
            address,
            qualification,
            experience_years,
            registration_number,
            registration_authority,
            registration_expiry_date,
            department_id,
            ward_id,
            designation,
            joining_date,
            employment_type,
            employment_status,
            emergency_contact_name,
            emergency_contact_relationship,
            emergency_contact_number,
            profile_photo_url,
            created_at
        `)
        .eq("hospital_id", currentProfile.hospital_id)
        .order("created_at", { ascending: false })
        .limit(1000);

    if (error) throw error;

    allStaff = data || [];
    renderStaff();
}

// ==========================================
// RENDER STAFF
// ==========================================

function renderStaff() {
    if (!tableBody) return;

    tableBody.replaceChildren();

    const searchTerm = searchInput?.value.trim().toLowerCase() || "";
    const selectedStatus = filterSelect?.value || "";

    const filteredStaff = allStaff.filter(staff => {
        const matchesSearch = [
            staff.full_name,
            staff.employee_id,
            staff.registration_number,
            staff.mobile_number,
            staff.designation
        ].some(item =>
            (item || "").toLowerCase().includes(searchTerm)
        );

        const matchesStatus =
            !selectedStatus ||
            normalizeStatus(staff.employment_status) === selectedStatus;

        return matchesSearch && matchesStatus;
    });

    if (totalStaff) {
        totalStaff.textContent = allStaff.length;
    }

    if (activeStaff) {
        activeStaff.textContent = allStaff.filter(
            staff => normalizeStatus(staff.employment_status) === "active"
        ).length;
    }

    if (inactiveStaff) {
        inactiveStaff.textContent = allStaff.filter(
            staff => normalizeStatus(staff.employment_status) === "inactive"
        ).length;
    }

    if (!filteredStaff.length) {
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
            formatStatus(normalizeStatus(staff.employment_status))
        );

        statusCell.classList.add("staff-status-cell");

        const actionCell = document.createElement("td");

        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.textContent = "Edit";
        editButton.className = "staff-edit-button";

        editButton.addEventListener("click", () => {
            editStaff(staff);
        });

        actionCell.appendChild(editButton);
        row.appendChild(actionCell);

        tableBody.appendChild(row);
    });
}

// ==========================================
// GET FORM DATA
// ==========================================

function getStaffFormData() {
    const experience = value("experience-years");

    return {
        hospital_id: currentProfile.hospital_id,

        employee_id: value("employee-id"),
        full_name: value("full-name"),

        date_of_birth: value("date-of-birth") || null,
        gender: value("gender") || null,
        blood_group: value("blood-group") || null,

        mobile_number: value("mobile-number") || null,
        email: value("email") || null,
        address: value("address") || null,

        qualification: value("qualification") || null,
        experience_years: experience ? Number(experience) : null,

        registration_number: value("registration-number") || null,
        registration_authority: value("registration-authority") || null,
        registration_expiry_date:
            value("registration-expiry-date") || null,

        department_id: departmentSelect?.value || null,
        ward_id: wardSelect?.value || null,

        designation: value("designation") || null,
        joining_date: value("joining-date") || null,
        employment_type: value("employment-type") || null,

        employment_status: normalizeStatus(
            $("employment-status")?.value || "active"
        ),

        emergency_contact_name:
            value("emergency-contact-name") || null,

        emergency_contact_relationship:
            value("emergency-contact-relationship") || null,

        emergency_contact_number:
            value("emergency-contact-number") || null,

        profile_photo_url: value("profile-photo-url") || null
    };
}

// ==========================================
// REGISTER / UPDATE STAFF
// ==========================================

staffForm?.addEventListener("submit", async event => {
    event.preventDefault();

    if (!currentProfile) return;

    clearMessage();

    const staffData = getStaffFormData();

    if (!staffData.employee_id || !staffData.full_name) {
        showMessage(
            "Employee ID and Full Name are required.",
            "error"
        );
        return;
    }

    if (
        staffData.experience_years !== null &&
        (!Number.isFinite(staffData.experience_years) ||
            staffData.experience_years < 0)
    ) {
        showMessage("Enter valid experience in years.", "error");
        return;
    }

    const allowedStatuses = [
        "active",
        "inactive",
        "on_leave",
        "left",
        "retired"
    ];

    if (!allowedStatuses.includes(staffData.employment_status)) {
        showMessage("Invalid employment status.", "error");
        return;
    }

    saveButton.disabled = true;
    saveButton.textContent = "Saving...";

    try {
        const editId = staffForm.dataset.editId;

        if (editId) {
            const { error } = await supabase
                .from("nursing_staff")
                .update(staffData)
                .eq("id", editId)
                .eq("hospital_id", currentProfile.hospital_id);

            if (error) throw error;

            showMessage(
                "Staff profile updated successfully.",
                "success"
            );

        } else {
            const { error } = await supabase
                .from("nursing_staff")
                .insert(staffData);

            if (error) throw error;

            showMessage(
                "Staff profile registered successfully.",
                "success"
            );
        }

        staffForm.reset();
        delete staffForm.dataset.editId;

        saveButton.textContent = "Register Staff";

        renderWardOptions();

        await loadStaff();

    } catch (error) {
        console.error("Staff save error:", error);

        showMessage(
            error.message || "Unable to save staff profile.",
            "error"
        );

    } finally {
        saveButton.disabled = false;

        if (!staffForm.dataset.editId) {
            saveButton.textContent = "Register Staff";
        }
    }
});

// ==========================================
// EDIT STAFF PROFILE
// ==========================================

function editStaff(staff) {
    staffForm.dataset.editId = staff.id;

    const values = {
        "employee-id": staff.employee_id,
        "full-name": staff.full_name,
        "date-of-birth": staff.date_of_birth,
        "gender": staff.gender,
        "blood-group": staff.blood_group,
        "mobile-number": staff.mobile_number,
        "email": staff.email,
        "address": staff.address,
        "qualification": staff.qualification,
        "experience-years": staff.experience_years,
        "registration-number": staff.registration_number,
        "registration-authority": staff.registration_authority,
        "registration-expiry-date": staff.registration_expiry_date,
        "designation": staff.designation,
        "joining-date": staff.joining_date,
        "employment-type": staff.employment_type,
        "employment-status": normalizeStatus(staff.employment_status),
        "emergency-contact-name": staff.emergency_contact_name,
        "emergency-contact-relationship": staff.emergency_contact_relationship,
        "emergency-contact-number": staff.emergency_contact_number,
        "profile-photo-url": staff.profile_photo_url
    };

    Object.entries(values).forEach(([id, fieldValue]) => {
        const element = $(id);

        if (element) {
            element.value = fieldValue ?? "";
        }
    });

    if (departmentSelect) {
        departmentSelect.value = staff.department_id || "";
    }

    renderWardOptions();

    if (wardSelect) {
        wardSelect.value = staff.ward_id || "";
    }

    saveButton.textContent = "Update Staff";

    clearMessage();

    staffForm.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}

// ==========================================
// EVENTS
// ==========================================

departmentSelect?.addEventListener("change", renderWardOptions);

searchInput?.addEventListener("input", renderStaff);
filterSelect?.addEventListener("change", renderStaff);

staffForm?.addEventListener("reset", () => {
    delete staffForm.dataset.editId;
    clearMessage();

    if (saveButton) {
        saveButton.textContent = "Register Staff";
    }

    setTimeout(renderWardOptions, 0);
});

// ==========================================
// LOGOUT
// ==========================================

logoutButton?.addEventListener("click", async () => {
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

// ==========================================
// PAGE INITIALIZATION
// ==========================================

async function initializeStaffPage() {
    try {
        const session = await getSession();

        if (!session) {
            window.location.replace("login.html");
            return;
        }

        const profile = await getProfile();

        if (!profile || !profile.is_active) {
            await logout();
            window.location.replace("login.html");
            return;
        }

        if (!managerRoles.includes(profile.role)) {
            showMessage(
                "You do not have permission to manage nursing staff.",
                "error"
            );
            return;
        }

        if (!profile.hospital_id) {
            throw new Error("Hospital account is not configured.");
        }

        currentProfile = profile;

        if (adminName) {
            adminName.textContent = profile.full_name || "Admin";
        }

        if (adminRole) {
            adminRole.textContent = profile.role.replaceAll("_", " ");
        }

        await Promise.all([
            loadDepartments(),
            loadWards()
        ]);

        await loadStaff();

    } catch (error) {
        console.error("Staff initialization error:", error);

        showMessage(
            error.message || "Unable to initialize Nursing Staff page.",
            "error"
        );
    }
}

initializeStaffPage();
