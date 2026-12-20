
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

const documentRoles = [
    "hospital_admin",
    "hr_manager"
];

let currentProfile = null;
let allStaff = [];
let allDepartments = [];
let allWards = [];
let allWardAssignments = [];
let allDocuments = [];
let allReservations = [];

const value = id => $(id)?.value?.trim() || "";

// =====================================
// MESSAGES
// =====================================

function showMessage(message, type = "info") {
    const box = $("id-creation-message");
    if (!box) return;

    box.textContent = message;
    box.className = `staff-message ${type}`;
}

function showDocumentMessage(message, type = "info") {
    const box = $("document-review-message");
    if (!box) return;

    box.textContent = message;
    box.className = `staff-message ${type}`;
}

function showReservationMessage(message, type = "info") {
    const box = $("reservation-message");
    if (!box) return;

    box.textContent = message;
    box.className = `staff-message ${type}`;
}

// =====================================
// HELPERS
// =====================================

function createElement(tag, className, text) {
    const element = document.createElement(tag);

    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;

    return element;
}

function addCell(row, text) {
    const cell = createElement("td", "", text || "—");
    row.appendChild(cell);
    return cell;
}

function formatDate(date) {
    if (!date) return "—";

    return new Date(date).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

function normalizeStatus(status) {
    const aliases = {
        "on leave": "on_leave",
        "left hospital": "left"
    };

    const normalized = (status || "active").toLowerCase().trim();

    return aliases[normalized] || normalized;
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

function formatReservationStatus(status) {
    return ({
        reserved: "Reserved",
        invited: "Invited",
        activated: "Activated",
        cancelled: "Cancelled",
        expired: "Expired"
    })[status] || status || "Unknown";
}

// =====================================
// HR TEMPORARY ID RESERVATION
// =====================================

const employeeIdForm = $("employee-id-form");
const createIdButton = $("create-employee-id-button");

employeeIdForm?.addEventListener("submit", async event => {
    event.preventDefault();

    if (!currentProfile) {
        showMessage("Please login again.", "error");
        return;
    }

    if (!documentRoles.includes(currentProfile.role)) {
        showMessage(
            "Only HR Manager or Hospital Admin can create employee IDs.",
            "error"
        );
        return;
    }

    const employeeId = value("temp-employee-id").toUpperCase();
    const email = value("staff-email").toLowerCase();
    const mobile = value("staff-mobile");

    if (!/^TEMP-NUR-[A-Z0-9]+-[0-9]{2}-[0-9]{4}$/.test(employeeId)) {
        showMessage(
            "Invalid ID format. Example: TEMP-NUR-AMD-26-0001",
            "error"
        );
        return;
    }

    if (!/^[0-9]{10}$/.test(mobile)) {
        showMessage(
            "Enter a valid 10-digit mobile number.",
            "error"
        );
        return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showMessage("Enter a valid email address.", "error");
        return;
    }

    createIdButton.disabled = true;
    createIdButton.textContent = "Please Wait...";

    showMessage("Creating temporary Employee ID reservation...", "info");

    try {
        const { data, error } = await supabase.functions.invoke(
            "hr-reserve-employee-id",
            {
                body: {
                    temp_employee_id: employeeId,
                    email,
                    mobile_number: mobile
                }
            }
        );

        if (error) {
            let errorMessage = error.message || "Reservation failed.";

            try {
                if (error.context instanceof Response) {
                    const responseData = await error.context.json();
                    errorMessage = responseData.error || errorMessage;
                }
            } catch {
                // Keep original error.
            }

            throw new Error(errorMessage);
        }

        if (!data?.success) {
            throw new Error(
                data?.error || "Unable to reserve Employee ID."
            );
        }

        showMessage(
            `Success! Temporary Employee ID ${employeeId} has been reserved. Staff account and profile have not been created yet. Email invitation is not active yet.`,
            "success"
        );

        employeeIdForm.reset();

        await loadReservations();

    } catch (error) {
        console.error("Employee ID reservation error:", error);

        showMessage(
            error.message || "Unable to reserve Employee ID. Please try again.",
            "error"
        );

    } finally {
        createIdButton.disabled = false;
        createIdButton.textContent = "Create Employee ID";
    }
});

// =====================================
// LOAD RESERVED EMPLOYEE IDS
// =====================================

async function loadReservations() {
    const panel = $("reserved-employee-ids-panel");
    const tbody = $("reservations-table-body");

    if (!panel || !tbody) return;

    if (!documentRoles.includes(currentProfile?.role)) {
        panel.style.display = "none";
        return;
    }

    panel.style.display = "";
    tbody.replaceChildren();

    const loadingRow = document.createElement("tr");
    const loadingCell = addCell(loadingRow, "Loading reservations...");
    loadingCell.colSpan = 6;
    tbody.appendChild(loadingRow);

    showReservationMessage("Loading reserved Employee IDs...", "info");

    try {
        const { data, error } = await supabase.functions.invoke(
            "hr-list-employee-reservations",
            {
                body: {
                    hospital_id: currentProfile.hospital_id
                }
            }
        );

        if (error) {
            let errorMessage = error.message || "Unable to load reservations.";

            try {
                if (error.context instanceof Response) {
                    const responseData = await error.context.json();
                    errorMessage = responseData.error || errorMessage;
                }
            } catch {
                // Keep original error.
            }

            throw new Error(errorMessage);
        }

        if (!data?.success) {
            throw new Error(
                data?.error || "Unable to load reservations."
            );
        }

        allReservations = data.reservations || [];

        renderReservations();

        showReservationMessage(
            `${allReservations.length} reservation(s) found.`,
            "success"
        );

    } catch (error) {
        console.error("Reservation loading error:", error);

        tbody.replaceChildren();

        const row = document.createElement("tr");
        const cell = addCell(
            row,
            "Unable to load reservations. Please refresh and try again."
        );

        cell.colSpan = 6;
        tbody.appendChild(row);

        showReservationMessage(
            error.message || "Unable to load reservations.",
            "error"
        );
    }
}

// =====================================
// RENDER RESERVED EMPLOYEE IDS
// =====================================

// =====================================
// RENDER RESERVED EMPLOYEE IDS
// =====================================

function renderReservations() {
    const tbody = $("reservations-table-body");
    if (!tbody) return;

    tbody.replaceChildren();

    if (!allReservations.length) {
        const row = document.createElement("tr");
        const cell = addCell(row, "No Employee ID reservations found.");
        cell.colSpan = 6;
        tbody.appendChild(row);
        return;
    }

    allReservations.forEach(reservation => {
        const row = document.createElement("tr");
        addCell(row, reservation.temp_employee_id);
        addCell(row, reservation.email);
        addCell(row, reservation.mobile_number);

        const statusCell = addCell(row, formatReservationStatus(reservation.status));
        statusCell.classList.add(`reservation-status-${reservation.status}`);
        addCell(row, formatDate(reservation.created_at));

        const actionCell = document.createElement("td");
        const viewButton = createElement("button", "record-view-button", "View");
        viewButton.type = "button";
        viewButton.setAttribute("aria-expanded", "false");
        actionCell.appendChild(viewButton);

        if (!reservation.linked_staff_id && reservation.status === "reserved") {
            const linkButton = createElement("button", "link-reserved-id-button", "Link to Existing Staff");
            linkButton.type = "button";
            linkButton.addEventListener("click", () => linkReservedEmployeeId(reservation, linkButton));
            actionCell.appendChild(linkButton);
        } else if (reservation.linked_staff_id) {
            actionCell.appendChild(createElement("span", "reservation-linked", "Linked"));
        }

        row.appendChild(actionCell);
        tbody.appendChild(row);

        const detailRow = document.createElement("tr");
        detailRow.className = "inline-view-row";
        detailRow.hidden = true;
        const detailCell = document.createElement("td");
        detailCell.colSpan = 6;
        const detailGrid = createElement("div", "inline-view-grid");
        [
            ["Temporary Employee ID", reservation.temp_employee_id],
            ["Email Address", reservation.email],
            ["Mobile Number", reservation.mobile_number],
            ["Status", formatReservationStatus(reservation.status)],
            ["Reserved On", formatDate(reservation.created_at)],
            ["Linked Staff Record", reservation.linked_staff_id ? "Yes" : "No"]
        ].forEach(([label, detail]) => {
            const item = createElement("div", "inline-view-item");
            item.append(createElement("span", "", label), createElement("strong", "", detail || "—"));
            detailGrid.appendChild(item);
        });
        detailCell.appendChild(detailGrid);
        detailRow.appendChild(detailCell);
        tbody.appendChild(detailRow);

        viewButton.addEventListener("click", () => {
            const opening = detailRow.hidden;
            detailRow.hidden = !opening;
            viewButton.textContent = opening ? "Hide" : "View";
            viewButton.setAttribute("aria-expanded", String(opening));
        });
    });
}

// =====================================
// LINK RESERVED ID TO EXISTING STAFF
// =====================================

async function linkReservedEmployeeId(reservation, button) {
    if (!documentRoles.includes(currentProfile?.role)) {
        showReservationMessage(
            "Only HR Manager or Hospital Admin can link reserved IDs.",
            "error"
        );
        return;
    }

    const confirmed = window.confirm(
        `Link ${reservation.temp_employee_id} to the existing active Staff Nurse record with email ${reservation.email}? No new account or staff record will be created.`
    );

    if (!confirmed) return;

    button.disabled = true;
    button.textContent = "Linking...";

    showReservationMessage(
        "Verifying the existing Staff Nurse account and linking the reserved ID...",
        "info"
    );

    try {
        const { data, error } = await supabase.functions.invoke(
            "hr-link-reserved-employee-id",
            {
                body: {
                    reservation_id: reservation.id
                }
            }
        );

        if (error) {
            let errorMessage = error.message || "Unable to link reserved ID.";

            try {
                if (error.context instanceof Response) {
                    const responseData = await error.context.json();
                    errorMessage = responseData.error || errorMessage;
                }
            } catch {
                // Keep original error.
            }

            throw new Error(errorMessage);
        }

        if (!data?.success) {
            throw new Error(data?.error || "Unable to link reserved ID.");
        }

        showReservationMessage(
            `${data.temp_employee_id} successfully linked to ${data.staff_name}. Existing Staff Nurse account retained; no duplicate created.`,
            "success"
        );

        await Promise.all([
            loadReservations(),
            loadStaff()
        ]);

    } catch (error) {
        console.error("Link reserved ID error:", error);

        showReservationMessage(
            error.message || "Unable to link reserved ID.",
            "error"
        );

        button.disabled = false;
        button.textContent = "Link to Existing Staff";
    }
}

// =====================================
// REFRESH RESERVATIONS
// =====================================

$("refresh-reservations-button")?.addEventListener(
    "click",
    async () => {
        const button = $("refresh-reservations-button");

        button.disabled = true;
        button.textContent = "Refreshing...";

        try {
            await loadReservations();
        } finally {
            button.disabled = false;
            button.textContent = "Refresh";
        }
    }
);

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
}

// =====================================
// STAFF PHOTO
// =====================================

async function getStaffPhotoUrl(path) {
    if (!path) return null;

    // New onboarding passport photos are stored in staff-documents.
    // Keep staff-photos as a fallback for older profile-photo uploads.
    for (const bucket of ["staff-documents", "staff-photos"]) {
        const { data, error } = await supabase.storage
            .from(bucket)
            .createSignedUrl(path, 3600);

        if (!error && data?.signedUrl) return data.signedUrl;
    }

    console.error("Unable to create a signed URL for staff photo:", path);
    return null;
}

function getNursingDesignation(staff) {
    const gender = String(staff.gender || "").trim().toLowerCase();
    if (gender === "male") return "Staff Brother";
    if (gender === "female") return "Staff Sister";
    return staff.designation || "—";
}

function formatJoiningDate(date) {
    if (!date) return "—";
    const parsed = new Date(date + "T00:00:00");
    if (Number.isNaN(parsed.getTime())) return "—";
    return parsed.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

async function openNursingStaffProfile(staff) {
    const modal = $("nursing-profile-modal");
    const content = $("nursing-profile-modal-content");
    if (!modal || !content) return;
    content.replaceChildren();

    const heading = createElement("h2", "nursing-profile-modal-title", staff.full_name || "Nursing Staff Profile");
    heading.id = "nursing-profile-modal-title";
    content.appendChild(heading);

    const photoUrl = await getStaffPhotoUrl(staff.profile_photo_url);
    if (photoUrl) {
        const photo = createElement("img", "nursing-profile-modal-photo");
        photo.src = photoUrl;
        photo.alt = staff.full_name ? `${staff.full_name} profile photo` : "Staff profile photo";
        content.appendChild(photo);
    }

    const sections = [
        ["Professional Details", [
            ["Employee ID", staff.permanent_employee_id || staff.employee_id || staff.temp_employee_id],
            ["Designation", getNursingDesignation(staff)],
            ["Qualification", staff.qualification],
            ["Registration Number", staff.registration_number],
            ["Registration Authority", staff.registration_authority],
            ["Registration Expiry Date", formatJoiningDate(staff.registration_expiry_date)],
            ["Joining Date", formatJoiningDate(staff.joining_date)],
            ["Employment Type", staff.employment_type],
            ["Employment Status", formatStatus(normalizeStatus(staff.employment_status))],
            ["Experience (Years)", staff.experience_years]
        ]],
        ["Personal Details", [
            ["Gender", staff.gender],
            ["Date of Birth", formatJoiningDate(staff.date_of_birth)],
            ["Mobile Number", staff.mobile_number],
            ["Email", staff.email],
            ["Address", staff.address],
            ["Blood Group", staff.blood_group],
            ["Previously Employed", staff.previously_employed === true ? "Yes" : staff.previously_employed === false ? "No" : "—"]
        ]],
        ["Emergency Contact", [
            ["Contact Name", staff.emergency_contact_name],
            ["Contact Number", staff.emergency_contact_number],
            ["Relationship", staff.emergency_contact_relationship]
        ]]
    ];

    sections.forEach(([sectionTitle, fields]) => {
        const section = createElement("section", "nursing-profile-detail-section");
        section.appendChild(createElement("h3", "", sectionTitle));
        const grid = createElement("div", "nursing-profile-detail-grid");
        fields.forEach(([label, raw]) => {
            const item = createElement("div", "nursing-profile-detail-item");
            item.append(createElement("span", "", label), createElement("strong", "", raw === null || raw === undefined || raw === "" ? "—" : String(raw)));
            grid.appendChild(item);
        });
        section.appendChild(grid);
        content.appendChild(section);
    });

    modal.hidden = false;
    document.body.classList.add("nursing-profile-modal-open");
}

document.addEventListener("click", event => {
    if (!event.target.closest("[data-close-profile]")) return;
    const modal = $("nursing-profile-modal");
    if (modal) modal.hidden = true;
    document.body.classList.remove("nursing-profile-modal-open");
});

document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    const modal = $("nursing-profile-modal");
    if (modal && !modal.hidden) {
        modal.hidden = true;
        document.body.classList.remove("nursing-profile-modal-open");
    }
});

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
            qualification,
            registration_number,
            gender,
            designation,
            joining_date,
            date_of_birth,
            mobile_number,
            email,
            address,
            employment_type,
            blood_group,
            experience_years,
            registration_authority,
            registration_expiry_date,
            emergency_contact_name,
            emergency_contact_number,
            emergency_contact_relationship,
            previously_employed,
            department_id,
            ward_id,
            employment_status,
            profile_photo_url,
            created_at
        `)
        .eq("hospital_id", currentProfile.hospital_id)
        .order("created_at", { ascending: false })
        .limit(1000);

    if (error) throw error;

    allStaff = data || [];

    const { data: assignmentRows, error: assignmentError } = await supabase
        .from("nursing_staff_ward_assignments")
        .select("nursing_staff_id, ward_id, effective_from")
        .eq("hospital_id", currentProfile.hospital_id)
        .eq("is_active", true)
        .lte("effective_from", new Date().toISOString().slice(0, 10));

    if (assignmentError) throw assignmentError;
    allWardAssignments = assignmentRows || [];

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
    const filter = value("staff-filter");

    const filtered = allStaff.filter(staff => {
        const searchable = [
            staff.full_name,
            staff.employee_id,
            staff.temp_employee_id,
            staff.permanent_employee_id,
            staff.registration_number
        ];

        const matchesSearch = searchable.some(item =>
            (item || "").toLowerCase().includes(search)
        );

        const matchesStatus =
            !filter ||
            normalizeStatus(staff.employment_status) === filter;

        return matchesSearch && matchesStatus;
    });

    const totalStaffMetric = $("total-staff");
    const activeStaffMetric = $("active-staff");
    const inactiveStaffMetric = $("inactive-staff");

    if (totalStaffMetric) totalStaffMetric.textContent = allStaff.length;
    if (activeStaffMetric) {
        activeStaffMetric.textContent = allStaff.filter(
            staff => normalizeStatus(staff.employment_status) === "active"
        ).length;
    }
    if (inactiveStaffMetric) {
        inactiveStaffMetric.textContent = allStaff.filter(
            staff => normalizeStatus(staff.employment_status) === "inactive"
        ).length;
    }

    if ($("nursing-profile-directory") && currentProfile?.role === "hr_manager") {
        const directory = $("nursing-profile-directory");
        const tableWrapper = $("nursing-profile-table-wrapper");
        if (directory) directory.hidden = false;
        if (tableWrapper) tableWrapper.hidden = true;
        if (!directory) return;
        directory.replaceChildren();
        if (!filtered.length) {
            directory.appendChild(createElement("p", "nursing-profile-empty", "No nursing staff profiles found."));
            return;
        }
        for (const staff of filtered) {
            const card = createElement("button", "nursing-id-card");
            card.type = "button";
            card.setAttribute("aria-label", `Open complete profile for ${staff.full_name || "nursing staff"}`);
            const photoUrl = await getStaffPhotoUrl(staff.profile_photo_url);
            const photo = createElement("img", "nursing-id-card-photo");
            photo.alt = staff.full_name ? `${staff.full_name} profile photo` : "Staff profile photo";
            if (photoUrl) photo.src = photoUrl;
            else photo.classList.add("is-empty");
            const identity = createElement("div", "nursing-id-card-identity");
            identity.append(
                createElement("strong", "nursing-id-card-name", staff.full_name || "Name not available"),
                createElement("span", "nursing-id-card-designation", getNursingDesignation(staff)),
                createElement("span", "nursing-id-card-employee-id", staff.permanent_employee_id || staff.employee_id || staff.temp_employee_id || "ID not assigned")
            );
            const details = createElement("div", "nursing-id-card-details");
            [
                ["Qualification", staff.qualification],
                ["Registration Number", staff.registration_number],
                ["Joining Date", formatJoiningDate(staff.joining_date)],
                ["Employment Status", formatStatus(normalizeStatus(staff.employment_status))]
            ].forEach(([label, detail]) => {
                const item = createElement("div", "nursing-id-card-field");
                item.append(createElement("span", "", label), createElement("strong", "", detail || "—"));
                details.appendChild(item);
            });
            card.append(photo, identity, details);
            card.addEventListener("click", () => openNursingStaffProfile(staff));
            directory.appendChild(card);
        }
        return;
    }

    const directory = $("nursing-profile-directory");
    const tableWrapper = $("nursing-profile-table-wrapper");
    if (directory) directory.hidden = true;
    if (tableWrapper) tableWrapper.hidden = false;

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

        photo.alt = staff.full_name || "Staff photo";
        photo.width = 36;
        photo.height = 36;

        const photoUrl = await getStaffPhotoUrl(
            staff.profile_photo_url
        );

        if (photoUrl) {
            photo.src = photoUrl;
        } else {
            photo.alt = "No photo";
        }

        photoCell.appendChild(photo);
        row.appendChild(photoCell);

        addCell(
            row,
            staff.permanent_employee_id ||
            staff.employee_id ||
            staff.temp_employee_id
        );

        addCell(row, staff.full_name);
        addCell(row, staff.qualification);
        addCell(row, staff.registration_number);

        addCell(
            row,
            allDepartments.find(d => d.id === staff.department_id)?.name
        );

        const currentWardAssignment = allWardAssignments.find(
            assignment => assignment.nursing_staff_id === staff.id
        );
        const currentWardId = currentWardAssignment?.ward_id || staff.ward_id;
        addCell(
            row,
            allWards.find(w => w.id === currentWardId)?.ward_name || "Not Assigned"
        );

        const status = addCell(
            row,
            formatStatus(normalizeStatus(staff.employment_status))
        );

        status.classList.add(
            `status-${normalizeStatus(staff.employment_status)}`
        );

        const actionCell = document.createElement("td");
        if (currentProfile?.role === "hr_manager") {
            const viewButton = createElement("button", "record-view-button", "View");
            viewButton.type = "button";
            viewButton.setAttribute("aria-expanded", "false");
            actionCell.appendChild(viewButton);

            const detailRow = document.createElement("tr");
            detailRow.className = "inline-view-row";
            detailRow.hidden = true;
            const detailCell = document.createElement("td");
            detailCell.colSpan = 9;
            const detailGrid = createElement("div", "inline-view-grid");
            const currentWardAssignment = allWardAssignments.find(
                assignment => assignment.nursing_staff_id === staff.id
            );
            const detailWardId = currentWardAssignment?.ward_id || staff.ward_id;
            [
                ["Full Name", staff.full_name],
                ["Employee ID", staff.permanent_employee_id || staff.employee_id || staff.temp_employee_id],
                ["Qualification", staff.qualification],
                ["Registration Number", staff.registration_number],
                ["Department", allDepartments.find(d => d.id === staff.department_id)?.name],
                ["Ward", allWards.find(w => w.id === detailWardId)?.ward_name || "Not Assigned"],
                ["Employment Status", formatStatus(normalizeStatus(staff.employment_status))],
                ["Registered On", formatDate(staff.created_at)]
            ].forEach(([label, detail]) => {
                const item = createElement("div", "inline-view-item");
                item.append(createElement("span", "", label), createElement("strong", "", detail || "—"));
                detailGrid.appendChild(item);
            });
            detailCell.appendChild(detailGrid);
            detailRow.appendChild(detailCell);

            viewButton.addEventListener("click", () => {
                const opening = detailRow.hidden;
                detailRow.hidden = !opening;
                viewButton.textContent = opening ? "Hide" : "View";
                viewButton.setAttribute("aria-expanded", String(opening));
            });

            row.appendChild(actionCell);
            tbody.appendChild(row);
            tbody.appendChild(detailRow);
            continue;
        } else {
            actionCell.textContent = "—";
        }
        row.appendChild(actionCell);
        tbody.appendChild(row);
    }
}

// =====================================
// DOCUMENT VERIFICATION
// =====================================

const documentNames = {
    identity_proof: "Identity Proof",
    nursing_registration: "Nursing Registration",
    qualification: "Qualification Certificate",
    class_10: "10th Certificate",
    class_12: "12th Certificate",
    experience: "Experience Certificate",
    relieving_letter: "Relieving Letter",
    passport_photo: "Passport Photo",
    other: "Other Document",
    course_completion: "Course Completion"
};

function formatDocumentStatus(status) {
    return ({
        pending: "Pending",
        verified: "Verified",
        rejected: "Rejected",
        correction_required: "Correction Required"
    })[status] || status;
}

function renderDocumentStaffRow(staff, documents) {
    const card = createElement("article", "document-card document-staff-row");
    const info = createElement("div", "document-staff-info");
    const name = createElement("h3", "", staff.full_name || "Unnamed Staff");
    const employeeId = staff.permanent_employee_id || staff.employee_id || staff.temp_employee_id || "Employee ID not assigned";
    const summary = createElement("p", "", `Employee ID: ${employeeId}`);
    const pending = documents.filter(doc => doc.verification_status === "pending").length;
    const count = createElement("p", "document-staff-count", `${documents.length} document(s) • ${pending} pending verification`);
    info.append(name, summary, count);

    const open = createElement("button", "record-view-button document-staff-open", "View Documents");
    open.type = "button";
    open.addEventListener("click", () => {
        const url = new URL("hr-staff-documents.html", window.location.href);
        url.searchParams.set("staff_id", staff.id);
        window.location.href = url.toString();
    });

    card.append(info, open);
    return card;
}

// =====================================
// LOAD DOCUMENTS - GROUPED BY STAFF
// =====================================

async function loadDocuments() {
    const panel = $("document-verification");
    const list = $("pending-documents-list");
    if (!panel || !list) return;

    if (!documentRoles.includes(currentProfile.role)) {
        panel.style.display = "none";
        return;
    }

    panel.style.display = "";
    list.replaceChildren(createElement("p", "", "Loading staff documents..."));

    const { data, error } = await supabase
        .from("staff_documents")
        .select("id,staff_id,document_type,file_name,file_path,verification_status,uploaded_at,reviewed_by,reviewed_at,review_remarks")
        .eq("hospital_id", currentProfile.hospital_id)
        .order("uploaded_at", { ascending: false })
        .limit(500);

    if (error) throw error;
    allDocuments = data || [];

    const pending = allDocuments.filter(doc => doc.verification_status === "pending").length;
    $("pending-document-count").textContent = `${pending} Pending`;
    list.replaceChildren();

    if (!allDocuments.length) {
        list.appendChild(createElement("div", "document-empty-state", "No documents submitted yet."));
        return;
    }

    const grouped = new Map();
    allDocuments.forEach(doc => {
        if (!grouped.has(doc.staff_id)) grouped.set(doc.staff_id, []);
        grouped.get(doc.staff_id).push(doc);
    });

    const staffRows = [...grouped.entries()].map(([staffId, docs]) => ({
        staff: allStaff.find(item => item.id === staffId),
        docs
    })).filter(item => item.staff);

    staffRows.forEach(({staff, docs}) => {
        list.appendChild(renderDocumentStaffRow(staff, docs));
    });

    if (!staffRows.length) {
        list.appendChild(createElement("div", "document-empty-state", "No matching staff records found for uploaded documents."));
    }
}

// =====================================
// REVIEW DOCUMENT
// =====================================

async function reviewDocument(documentId, status, remarksInput, actions) {
    if (!documentRoles.includes(currentProfile?.role)) {
        showDocumentMessage(
            "You are not authorized to review documents.",
            "error"
        );
        return;
    }

    const remarks = remarksInput.value.trim();

    if (
        ["rejected", "correction_required"].includes(status) &&
        !remarks
    ) {
        showDocumentMessage(
            "Please enter remarks before rejecting or requesting correction.",
            "error"
        );
        remarksInput.focus();
        return;
    }

    const buttons = actions.querySelectorAll("button");

    buttons.forEach(button => button.disabled = true);

    showDocumentMessage("Saving review...", "info");

    try {
        const { error } = await supabase.rpc(
            "nms_review_staff_document",
            {
                p_document_id: documentId,
                p_status: status,
                p_remarks: remarks || null
            }
        );

        if (error) throw error;

        showDocumentMessage(
            `Document marked ${formatDocumentStatus(status).toLowerCase()}.`,
            "success"
        );

        await Promise.all([loadDocuments(), loadStaff()]);

    } catch (error) {
        console.error("Document review error:", error);

        showDocumentMessage(
            error.message || "Unable to save document review.",
            "error"
        );

        buttons.forEach(button => button.disabled = false);
    }
}

// =====================================
// SEARCH AND FILTER
// =====================================

$("staff-search")?.addEventListener("input", renderStaff);
$("staff-filter")?.addEventListener("change", renderStaff);

// =====================================
// LOGOUT
// =====================================

$("logout-button")?.addEventListener("click", async () => {
    try {
        await logout();
        window.location.replace("login.html");
    } catch (error) {
        console.error("Logout error:", error);
    }
});

// =====================================
// SHARED RESPONSIVE SIDEBAR
// =====================================

function setupStaffSidebar(profile) {
    const sidebar = document.querySelector(".sidebar");
    const toggle = document.querySelector(".sidebar-toggle");
    const nav = sidebar?.querySelector(".sidebar-nav");
    if (!sidebar || !toggle || !nav) return;

    if (String(profile?.role || "").trim().toLowerCase() === "nursing_superintendent") {
        const menuItems = [
            ["Dashboard", "dashboard.html"],
            ["Patients", "patients.html"],
            ["Departments & Wards", "nursing-department.html"],
            ["Attendance", "attendance.html"],
            ["Duty Roster", "duty_roster.html"],
            ["Leave & Other Work", "dashboard.html#leave-other-work"],
            ["Nursing Handover", "nursing-handover.html"],
            ["User Account Management", "dashboard.html#account-management"],
            ["Reports", "dashboard.html#reports"],
            ["Profile / Settings", "dashboard.html#settings"]
        ];
        nav.replaceChildren();
        const currentPath = window.location.pathname.split("/").pop() || "dashboard.html";
        const currentHash = window.location.hash;
        menuItems.forEach(([label, href]) => {
            const link = document.createElement("a");
            link.textContent = label;
            link.href = href;
            const [targetPath, targetHash = ""] = href.split("#");
            if (targetPath === currentPath && (targetHash ? currentHash === "#" + targetHash : !currentHash)) {
                link.classList.add("active");
                link.setAttribute("aria-current", "page");
            }
            nav.appendChild(link);
        });
    }

    if (String(profile?.role || "").trim().toLowerCase() === "super_admin") {
        const menuItems = [
            ["Dashboard", "dashboard.html"],
            ["Hospitals", "dashboard.html#hospitals"],
            ["Hospital Overview", "dashboard.html#hospital-overview"],
            ["Reports", "dashboard.html#reports"],
            ["Settings", "dashboard.html#settings"],
            ["User Account Management", "dashboard.html#account-management"],
            ["Patients", "patients.html"],
            ["Attendance", "attendance.html"]
        ];
        nav.replaceChildren();
        menuItems.forEach(([label, href]) => {
            const link = document.createElement("a");
            link.textContent = label;
            link.href = href;
            if (label === "Nursing Profile" && window.location.pathname.endsWith("nursing_profile.html")) link.classList.add("active");
            if (label === "Staff Management" && window.location.pathname.endsWith("nursing_staff.html")) link.classList.add("active");
            nav.appendChild(link);
        });
        ["hr-id-creation", "reserved-employee-ids-panel", "document-verification"].forEach(id => {
            const panel = $(id);
            if (panel) panel.hidden = true;
        });
        const subtitle = document.querySelector(".dashboard-header p");
        if (subtitle) subtitle.textContent = "View-only nursing staff records for your assigned hospital";
    }

    if (String(profile?.role || "").trim().toLowerCase() === "hr_manager") {
        const workspaceMenu = $("hr-workspace-menu");
        const staffRecordsPanel = $("nursing-staff-records-panel");
        const hrIntro = $("hr-management-intro");
        if (workspaceMenu) workspaceMenu.hidden = false;
        if (hrIntro) hrIntro.hidden = false;
        if (staffRecordsPanel) staffRecordsPanel.hidden = true;
        ["hr-id-creation", "reserved-employee-ids-panel", "document-verification"].forEach(id => {
            const panel = $(id);
            if (panel) panel.hidden = true;
        });

        const menuItems = [
            ["Dashboard", "dashboard.html"],
            ["Staff Profile Verification", "dashboard.html#staff-profile-review"],
            ["Staff Management", "nursing_staff.html"],
            ["Nursing Profile", "nursing_profile.html"],
            ["Attendance", "attendance.html"]
        ];
        nav.replaceChildren();
        menuItems.forEach(([label, href]) => {
            const link = document.createElement("a");
            link.textContent = label;
            link.href = href;
            if (label === "Staff Management" && window.location.pathname.endsWith("nursing_staff.html")) link.classList.add("active");
            if (label === "Nursing Profile" && window.location.pathname.endsWith("nursing_profile.html")) link.classList.add("active");
            nav.appendChild(link);
        });
    }

    toggle.addEventListener("click", () => {
        const open = sidebar.classList.toggle("mobile-open");
        toggle.setAttribute("aria-expanded", String(open));
        toggle.textContent = open ? "✕ Close Menu" : "☰ Menu";
    });

    nav.querySelectorAll("a").forEach(link => {
        link.addEventListener("click", () => {
            if (window.matchMedia("(max-width: 650px)").matches) {
                sidebar.classList.remove("mobile-open");
                toggle.setAttribute("aria-expanded", "false");
                toggle.textContent = "☰ Menu";
            }
        });
    });
}

// =====================================
// HR STAFF MANAGEMENT WORKSPACE NAVIGATION
// =====================================

const hrWorkspaceMenu = $("hr-workspace-menu");

hrWorkspaceMenu?.addEventListener("click", event => {
    const card = event.target.closest("[data-hr-workspace]");
    if (!card) return;

    const targetId = card.dataset.hrWorkspace;
    const targetPanel = $(targetId);
    if (!targetPanel) return;

    hrWorkspaceMenu.hidden = true;
    ["hr-id-creation", "reserved-employee-ids-panel", "document-verification"].forEach(id => {
        const panel = $(id);
        if (panel) panel.hidden = id !== targetId;
    });

    targetPanel.scrollIntoView({ behavior: "smooth", block: "start" });
});

document.querySelectorAll(".hr-workspace-back").forEach(button => {
    button.addEventListener("click", () => {
        ["hr-id-creation", "reserved-employee-ids-panel", "document-verification"].forEach(id => {
            const panel = $(id);
            if (panel) panel.hidden = true;
        });
        if (hrWorkspaceMenu) hrWorkspaceMenu.hidden = false;
        hrWorkspaceMenu?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
});

// =====================================
// NURSING PROFILE WORKSPACE NAVIGATION
// =====================================

const nursingProfileMenu = $("nursing-profile-menu");
const nursingProfileRecords = $("nursing-staff-records-panel");

nursingProfileMenu?.addEventListener("click", event => {
    const card = event.target.closest("[data-profile-workspace]");
    if (!card || !nursingProfileRecords) return;

    nursingProfileMenu.hidden = true;
    nursingProfileRecords.hidden = false;
    nursingProfileRecords.scrollIntoView({ behavior: "smooth", block: "start" });
});

$("nursing-profile-back")?.addEventListener("click", () => {
    if (nursingProfileRecords) nursingProfileRecords.hidden = true;
    if (nursingProfileMenu) nursingProfileMenu.hidden = false;
    nursingProfileMenu?.scrollIntoView({ behavior: "smooth", block: "start" });
});

// =====================================
// INITIALIZE PAGE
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

        const currentPage = window.location.pathname.split("/").pop();
        if (currentPage === "nursing_profile.html" && profile.role !== "hr_manager") {
            window.location.replace("dashboard.html");
            return;
        }

        if (!managerRoles.includes(profile.role)) {
            window.location.replace("dashboard.html");
            return;
        }

        if (!profile.hospital_id) {
            throw new Error("Hospital account is not configured.");
        }

        currentProfile = profile;
        setupStaffSidebar(profile);

        $("admin-name").textContent =
            profile.full_name || "Admin";

        $("admin-role").textContent =
            profile.role.replaceAll("_", " ");

        if (!documentRoles.includes(profile.role)) {
            const idPanel = $("hr-id-creation");
            const documentPanel = $("document-verification");
            const reservationPanel = $("reserved-employee-ids-panel");

            if (idPanel) idPanel.style.display = "none";
            if (documentPanel) documentPanel.style.display = "none";
            if (reservationPanel) reservationPanel.style.display = "none";
        }

        await Promise.all([
            loadDepartments(),
            loadWards()
        ]);

        await loadStaff();

        if (documentRoles.includes(profile.role)) {
            await Promise.all([
                loadDocuments(),
                loadReservations()
            ]);
        }

    } catch (error) {
        console.error("Nursing Staff initialization error:", error);

        showMessage(
            error.message || "Unable to load Nursing Staff page.",
            "error"
        );

        showDocumentMessage(
            error.message || "Unable to load document verification.",
            "error"
        );

        showReservationMessage(
            error.message || "Unable to load reservations.",
            "error"
        );
    }
}

initializeStaffPage();
