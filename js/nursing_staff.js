
import { supabase } from "./supabase.js";
import { getSession, getProfile, logout } from "./auth.js";

const $ = id => document.getElementById(id);

const managerRoles = [
    "super_admin",
    "hospital_admin",
    "hr_manager",
    "nursing_superintendent",
    "deputy_superintendent",
    "nursing_supervisor"
];

const accountCreatorRoles = [
    "super_admin",
    "hospital_admin",
    "hr_manager"
];

let currentProfile = null;
let allStaff = [];
let allDepartments = [];
let allWards = [];

const staffForm = $("staff-form");
const saveButton = $("save-staff-button");
const messageBox = $("staff-message");
const departmentSelect = $("department-id");
const wardSelect = $("ward-id");
const photoInput = $("staff-photo");
const photoPreview = $("staff-photo-preview");
const employeeInput = $("employee-id");
const passwordInput = $("initial-password");

const value = id => $(id)?.value?.trim() || "";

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

function formatStatus(status) {
    return ({
        active: "Active",
        inactive: "Inactive",
        on_leave: "On Leave",
        left: "Left Hospital",
        retired: "Retired"
    })[status] || status || "Active";
}

function normalizeStatus(status) {
    const aliases = {
        "on leave": "on_leave",
        "left hospital": "left"
    };

    const normalized = (status || "active").toLowerCase().trim();

    return aliases[normalized] || normalized;
}

function createOption(value, label) {
    const option = document.createElement("option");

    option.value = value;
    option.textContent = label;

    return option;
}

function addCell(row, content) {
    const cell = document.createElement("td");

    cell.textContent = content ?? "—";
    row.appendChild(cell);

    return cell;
}

// =====================================
// PHOTO SIGNED URL
// =====================================

async function getStaffPhotoUrl(path) {
    if (!path) return null;

    const { data, error } = await supabase.storage
        .from("staff-photos")
        .createSignedUrl(path, 3600);

    if (error) {
        console.error("Staff photo URL error:", error);
        return null;
    }

    return data?.signedUrl || null;
}

// =====================================
// PHOTO PREVIEW
// =====================================

photoInput?.addEventListener("change", () => {
    const file = photoInput.files?.[0];

    if (!file) return;

    const allowed = [
        "image/jpeg",
        "image/png",
        "image/webp"
    ];

    if (!allowed.includes(file.type) || file.size > 5 * 1024 * 1024) {
        photoInput.value = "";
        showMessage("Select JPG, PNG or WEBP image under 5 MB.", "error");
        return;
    }

    if (photoPreview) {
        if (photoPreview.dataset.objectUrl) {
            URL.revokeObjectURL(photoPreview.dataset.objectUrl);
        }

        const objectUrl = URL.createObjectURL(file);

        photoPreview.dataset.objectUrl = objectUrl;
        photoPreview.src = objectUrl;
        photoPreview.style.display = "block";
    }

    clearMessage();
});

// =====================================
// PHOTO UPLOAD
// =====================================

async function uploadStaffPhoto(staffId) {
    const file = photoInput?.files?.[0];

    if (!file) return null;

    const extensions = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp"
    };

    const extension = extensions[file.type];

    if (!extension || file.size > 5 * 1024 * 1024) {
        throw new Error("Invalid photo. Maximum size is 5 MB.");
    }

    const path =
        `${currentProfile.hospital_id}/${staffId}/${crypto.randomUUID()}.${extension}`;

    const { error } = await supabase.storage
        .from("staff-photos")
        .upload(path, file, {
            contentType: file.type,
            upsert: false
        });

    if (error) throw error;

    return path;
}

// =====================================
// SAVE PHOTO PATH
// =====================================

async function savePhotoPath(staffId, path) {
    const { error } = await supabase
        .from("nursing_staff")
        .update({ profile_photo_url: path })
        .eq("id", staffId)
        .eq("hospital_id", currentProfile.hospital_id);

    if (error) throw error;
}

// =====================================
// LOAD DEPARTMENTS
// =====================================

async function loadDepartments() {
    const { data, error } = await supabase
        .from("departments")
        .select("id,name")
        .eq("hospital_id", currentProfile.hospital_id)
        .order("name");

    if (error) throw error;

    allDepartments = data || [];

    departmentSelect?.replaceChildren(
        createOption("", "Select Department"),
        ...allDepartments.map(d =>
            createOption(d.id, d.name)
        )
    );
}

// =====================================
// LOAD WARDS
// =====================================

async function loadWards() {
    const { data, error } = await supabase
        .from("wards")
        .select("id,ward_name,department_id")
        .eq("hospital_id", currentProfile.hospital_id)
        .order("ward_name");

    if (error) throw error;

    allWards = data || [];

    renderWardOptions();
}

function renderWardOptions() {
    if (!wardSelect) return;

    const departmentId = departmentSelect?.value || "";

    const wards = allWards.filter(w =>
        !departmentId || w.department_id === departmentId
    );

    wardSelect.replaceChildren(
        createOption("", "Select Ward"),
        ...wards.map(w =>
            createOption(w.id, w.ward_name)
        )
    );
}

departmentSelect?.addEventListener("change", renderWardOptions);

// =====================================
// LOAD STAFF
// =====================================

async function loadStaff() {
    const { data, error } = await supabase
        .from("nursing_staff")
        .select(`
            id,
            employee_id,
            temp_employee_id,
            permanent_employee_id,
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
            onboarding_status,
            created_at
        `)
        .eq("hospital_id", currentProfile.hospital_id)
        .order("created_at", { ascending: false })
        .limit(1000);

    if (error) throw error;

    allStaff = data || [];

    await renderStaff();
}

// =====================================
// RENDER STAFF
// =====================================

async function renderStaff() {
    const tbody = $("staff-table-body");

    if (!tbody) return;

    tbody.replaceChildren();

    const search = value("staff-search").toLowerCase();
    const status = value("staff-filter");

    const filtered = allStaff.filter(staff => {
        const matchesSearch = [
            staff.full_name,
            staff.employee_id,
            staff.temp_employee_id,
            staff.permanent_employee_id,
            staff.registration_number,
            staff.mobile_number,
            staff.designation
        ].some(v =>
            (v || "").toLowerCase().includes(search)
        );

        const matchesStatus =
            !status ||
            normalizeStatus(staff.employment_status) === status;

        return matchesSearch && matchesStatus;
    });

    $("total-staff").textContent = allStaff.length;

    $("active-staff").textContent = allStaff.filter(
        s => normalizeStatus(s.employment_status) === "active"
    ).length;

    $("inactive-staff").textContent = allStaff.filter(
        s => normalizeStatus(s.employment_status) === "inactive"
    ).length;

    if (!filtered.length) {
        const row = document.createElement("tr");
        const cell = addCell(row, "No nursing staff records found.");

        cell.colSpan = 9;
        tbody.appendChild(row);

        return;
    }

    for (const staff of filtered) {
        const row = document.createElement("tr");

        const photoCell = document.createElement("td");
        const photo = document.createElement("img");

        photo.className = "staff-table-photo";
        photo.alt = staff.full_name || "Staff photo";

        const photoUrl = await getStaffPhotoUrl(
            staff.profile_photo_url
        );

        if (photoUrl) {
            photo.src = photoUrl;
        } else {
            photo.alt = "No photo";
            photo.classList.add("no-photo");
        }

        photoCell.appendChild(photo);
        row.appendChild(photoCell);

        addCell(row, staff.employee_id);
        addCell(row, staff.full_name);
        addCell(row, staff.qualification);
        addCell(row, staff.registration_number);

        addCell(
            row,
            allDepartments.find(d =>
                d.id === staff.department_id
            )?.name
        );

        addCell(
            row,
            allWards.find(w =>
                w.id === staff.ward_id
            )?.ward_name
        );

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

        tbody.appendChild(row);
    }
}

// =====================================
// FORM DATA FOR EDGE FUNCTION
// =====================================

function getStaffFormData() {
    const experience = value("experience-years");

    return {
        hospital_id: currentProfile.hospital_id,

        temp_employee_id: value("employee-id"),
        full_name: value("full-name"),

        email: value("email"),
        initial_password: value("initial-password"),

        date_of_birth: value("date-of-birth") || null,
        gender: value("gender") || null,
        blood_group: value("blood-group") || null,

        mobile_number: value("mobile-number") || null,
        address: value("address") || null,

        qualification: value("qualification") || null,

        experience_years:
            experience ? Number(experience) : null,

        registration_number:
            value("registration-number") || null,

        registration_authority:
            value("registration-authority") || null,

        registration_expiry_date:
            value("registration-expiry-date") || null,

        department_id: departmentSelect?.value || null,
        ward_id: wardSelect?.value || null,

        designation: value("designation") || null,
        joining_date: value("joining-date") || null,
        employment_type: value("employment-type") || null,

        employment_status:
            normalizeStatus(value("employment-status")),

        emergency_contact_name:
            value("emergency-contact-name") || null,

        emergency_contact_relationship:
            value("emergency-contact-relationship") || null,

        emergency_contact_number:
            value("emergency-contact-number") || null
    };
}

// =====================================
// CREATE STAFF USING EDGE FUNCTION
// =====================================

async function createStaff(staffData) {
    const { data, error } = await supabase.functions.invoke(
        "hr-create-staff",
        {
            body: staffData
        }
    );

    if (error) {
        let message = error.message || "Staff account creation failed.";

        try {
            const details = await error.context?.json();

            if (details?.error) {
                message = details.error;
            }
        } catch {
            // Keep original error message
        }

        throw new Error(message);
    }

    if (!data?.success || !data?.staff?.id) {
        throw new Error(
            data?.error || "Staff account creation failed."
        );
    }

    return data.staff;
}

// =====================================
// SAVE STAFF
// =====================================

staffForm?.addEventListener("submit", async event => {
    event.preventDefault();
    clearMessage();

    if (!currentProfile) return;

    const editId = staffForm.dataset.editId;
    const isEditing = Boolean(editId);

    if (
        !isEditing &&
        !accountCreatorRoles.includes(currentProfile.role)
    ) {
        showMessage(
            "Only HR Manager, Hospital Admin or Super Admin can create staff accounts.",
            "error"
        );
        return;
    }

    const staffData = getStaffFormData();

    if (!staffData.temp_employee_id || !staffData.full_name) {
        showMessage(
            "Temporary Employee ID and Full Name are required.",
            "error"
        );
        return;
    }

    if (
        !isEditing &&
        !/^TEMP-NUR-[A-Z0-9]+-[0-9]{2}-[0-9]{4}$/.test(
            staffData.temp_employee_id
        )
    ) {
        showMessage(
            "Invalid Temporary Employee ID format. Example: TEMP-NUR-AMD-26-0001",
            "error"
        );
        return;
    }

    if (
        !isEditing &&
        (!staffData.email || !staffData.initial_password)
    ) {
        showMessage(
            "Email and Initial Login Password are required.",
            "error"
        );
        return;
    }

    if (
        !isEditing &&
        staffData.initial_password.length < 12
    ) {
        showMessage(
            "Initial password must contain at least 12 characters.",
            "error"
        );
        return;
    }

    if (
        staffData.experience_years !== null &&
        (
            !Number.isFinite(staffData.experience_years) ||
            staffData.experience_years < 0 ||
            staffData.experience_years > 99
        )
    ) {
        showMessage("Enter valid experience years.", "error");
        return;
    }

    saveButton.disabled = true;
    saveButton.textContent = isEditing
        ? "Updating..."
        : "Creating Account...";

    try {
        let staffId = editId;

        if (isEditing) {
            // Employee IDs are deliberately excluded.
            // Existing IDs cannot be changed through this form.

            const updateData = {
                full_name: staffData.full_name,

                date_of_birth: staffData.date_of_birth,
                gender: staffData.gender,
                blood_group: staffData.blood_group,

                mobile_number: staffData.mobile_number,
                email: staffData.email,
                address: staffData.address,

                qualification: staffData.qualification,
                experience_years: staffData.experience_years,

                registration_number: staffData.registration_number,
                registration_authority:
                    staffData.registration_authority,
                registration_expiry_date:
                    staffData.registration_expiry_date,

                department_id: staffData.department_id,
                ward_id: staffData.ward_id,

                designation: staffData.designation,
                joining_date: staffData.joining_date,
                employment_type: staffData.employment_type,
                employment_status: staffData.employment_status,

                emergency_contact_name:
                    staffData.emergency_contact_name,

                emergency_contact_relationship:
                    staffData.emergency_contact_relationship,

                emergency_contact_number:
                    staffData.emergency_contact_number
            };

            const { error } = await supabase
                .from("nursing_staff")
                .update(updateData)
                .eq("id", editId)
                .eq("hospital_id", currentProfile.hospital_id);

            if (error) throw error;

        } else {
            const newStaff = await createStaff(staffData);
            staffId = newStaff.id;
        }

        // Upload photo separately after staff record exists.
        let photoWarning = "";

        try {
            const photoPath = await uploadStaffPhoto(staffId);

            if (photoPath) {
                await savePhotoPath(staffId, photoPath);
            }
        } catch (photoError) {
            console.error("Photo upload error:", photoError);

            photoWarning =
                " Staff details saved, but photo upload failed. Check storage permissions.";
        }

        staffForm.reset();
        delete staffForm.dataset.editId;

        if (employeeInput) {
            employeeInput.readOnly = false;
        }

        if (passwordInput) {
            passwordInput.required = true;
            passwordInput.disabled = false;
            passwordInput.closest(".form-group")?.style.removeProperty("display");
        }

        if (photoPreview) {
            if (photoPreview.dataset.objectUrl) {
                URL.revokeObjectURL(photoPreview.dataset.objectUrl);
                delete photoPreview.dataset.objectUrl;
            }

            photoPreview.removeAttribute("src");
            photoPreview.style.display = "none";
        }

        await loadStaff();

        showMessage(
            (isEditing
                ? "Staff profile updated successfully."
                : "Staff account and Temporary ID created successfully.")
                + photoWarning,
            photoWarning ? "info" : "success"
        );

    } catch (error) {
        console.error("Staff save error:", error);

        showMessage(
            error.message || "Unable to save staff.",
            "error"
        );

    } finally {
        saveButton.disabled = false;

        saveButton.textContent =
            staffForm.dataset.editId
                ? "Update Staff"
                : "Create Staff Account";
    }
});

// =====================================
// EDIT STAFF
// =====================================

async function editStaff(staff) {
    staffForm.dataset.editId = staff.id;

    const fields = {
        "employee-id":
            staff.temp_employee_id || staff.employee_id,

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
        "employment-status":
            normalizeStatus(staff.employment_status),

        "emergency-contact-name": staff.emergency_contact_name,
        "emergency-contact-relationship":
            staff.emergency_contact_relationship,

        "emergency-contact-number":
            staff.emergency_contact_number,

        "profile-photo-url": staff.profile_photo_url
    };

    Object.entries(fields).forEach(([id, val]) => {
        if ($(id)) {
            $(id).value = val ?? "";
        }
    });

    // Lock Employee ID during editing
    if (employeeInput) {
        employeeInput.readOnly = true;
    }

    // Initial password is only for new accounts
    if (passwordInput) {
        passwordInput.value = "";
        passwordInput.required = false;
        passwordInput.disabled = true;

        passwordInput.closest(".form-group")?.style.setProperty(
            "display",
            "none"
        );
    }

    if (departmentSelect) {
        departmentSelect.value = staff.department_id || "";
    }

    renderWardOptions();

    if (wardSelect) {
        wardSelect.value = staff.ward_id || "";
    }

    if (photoInput) {
        photoInput.value = "";
    }

    if (photoPreview) {
        const url = await getStaffPhotoUrl(
            staff.profile_photo_url
        );

        if (url) {
            photoPreview.src = url;
            photoPreview.style.display = "block";
        } else {
            photoPreview.removeAttribute("src");
            photoPreview.style.display = "none";
        }
    }

    saveButton.textContent = "Update Staff";

    clearMessage();

    staffForm.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}

// =====================================
// SEARCH AND FILTER
// =====================================

$("staff-search")?.addEventListener("input", renderStaff);
$("staff-filter")?.addEventListener("change", renderStaff);

// =====================================
// FORM RESET
// =====================================

staffForm?.addEventListener("reset", () => {
    delete staffForm.dataset.editId;

    clearMessage();

    if (employeeInput) {
        employeeInput.readOnly = false;
    }

    if (passwordInput) {
        passwordInput.required = true;
        passwordInput.disabled = false;
        passwordInput.value = "";

        passwordInput.closest(".form-group")?.style.removeProperty("display");
    }

    if (saveButton) {
        saveButton.textContent = "Create Staff Account";
    }

    if (photoPreview) {
        if (photoPreview.dataset.objectUrl) {
            URL.revokeObjectURL(photoPreview.dataset.objectUrl);
            delete photoPreview.dataset.objectUrl;
        }

        photoPreview.removeAttribute("src");
        photoPreview.style.display = "none";
    }

    setTimeout(renderWardOptions, 0);
});

// =====================================
// LOGOUT
// =====================================

$("logout-button")?.addEventListener("click", async () => {
    try {
        await logout();
        window.location.replace("login.html");
    } catch (error) {
        console.error(error);
        showMessage("Unable to sign out.", "error");
    }
});

// =====================================
// INITIALIZE
// =====================================

async function initializeStaffPage() {
    try {
        const session = await getSession();

        if (!session) {
            window.location.replace("login.html");
            return;
        }

        const profile = await getProfile();

        if (!profile || profile.is_active === false) {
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

        $("admin-name").textContent =
            profile.full_name || "Admin";

        $("admin-role").textContent =
            profile.role.replaceAll("_", " ");

        await Promise.all([
            loadDepartments(),
            loadWards()
        ]);

        await loadStaff();

    } catch (error) {
        console.error("Initialization error:", error);

        showMessage(
            error.message || "Unable to load Nursing Staff.",
            "error"
        );
    }
}

initializeStaffPage();
