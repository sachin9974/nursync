
import { supabase } from "./supabase.js";
import { getSession, getProfile, logout } from "./auth.js";
import { setupStaffSidebar } from "./components/nursing-staff-sidebar.js";
import { fetchDepartments, fetchWards, fetchNursingStaffRecords, getStaffPhotoUrl as createStaffPhotoUrl } from "./data/nursing-staff-data.js";
import { renderNursingStaffRecordsTable } from "./components/nursing-staff-records-table.js";

const $ = id => document.getElementById(id);

const managerRoles = [
    "super_admin",
    "hospital_admin",
    "hr_manager",
    "nursing_superintendent",
    "deputy_superintendent",
    "nursing_supervisor"
];

let currentProfile = null;
let allStaff = [];
let allDepartments = [];
let allWards = [];
let allWardAssignments = [];

const value = id => $(id)?.value?.trim() || "";

function showMessage(message, type = "info") {
    const box = $("staff-page-message");
    if (!box) return;
    box.textContent = message;
    box.className = `staff-message ${type}`;
    box.hidden = false;
}

// LOAD DEPARTMENTS
// =====================================

async function loadDepartments() {
    allDepartments = await fetchDepartments(supabase, currentProfile.hospital_id);
}

// =====================================
// LOAD WARDS
// =====================================

async function loadWards() {
    allWards = await fetchWards(supabase, currentProfile.hospital_id);
}

// =====================================
// STAFF PHOTO
// =====================================

async function getStaffPhotoUrl(path) {
    return createStaffPhotoUrl(supabase, path);
}

// =====================================
// LOAD STAFF
// =====================================

async function loadStaff() {
    const records = await fetchNursingStaffRecords(supabase, currentProfile.hospital_id);
    allStaff = records.staff;
    allWardAssignments = records.wardAssignments;
    await renderStaff();
}

// =====================================
// RENDER STAFF
// =====================================

async function renderStaff() {
    await renderNursingStaffRecordsTable({
        tbody: $("staff-table-body"),
        staff: allStaff,
        departments: allDepartments,
        wards: allWards,
        wardAssignments: allWardAssignments,
        role: currentProfile?.role,
        search: value("staff-search"),
        filter: value("staff-filter"),
        photoUrl: getStaffPhotoUrl,
        metrics: {
            total: $("total-staff"),
            active: $("active-staff"),
            inactive: $("inactive-staff")
        }
    });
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
// HR WORKSPACE LINKS TO DEDICATED PAGES

const hrWorkspaceMenu = $("hr-workspace-menu");
hrWorkspaceMenu?.addEventListener("click", event => {
    const card = event.target.closest("[data-hr-url]");
    if (!card) return;
    const destination = card.dataset.hrUrl;
    if (destination) window.location.href = destination;
});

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

        if (!["hr_manager", "hospital_admin"].includes(profile.role)) {
            await Promise.all([
                loadDepartments(),
                loadWards()
            ]);
            await loadStaff();
        }

    } catch (error) {
        console.error("Nursing Staff initialization error:", error);

        showMessage(
            error.message || "Unable to load Nursing Staff page.",
            "error"
        );
    }
}

initializeStaffPage();
