import { setupSharedNavigation } from "./components/shared-navigation.js?v=20261224-menu-stability-2";
setupSharedNavigation();

import { supabase } from "./core/supabase.js";
import { getSession, getProfile, logout } from "./core/auth.js";
import { setupStaffSidebar } from "./components/nursing-staff-sidebar.js?v=20261224-menu-stability-2";
import { fetchDepartments, fetchWards, fetchNursingStaffRecords, getStaffPhotoUrl as createStaffPhotoUrl } from "./data/nursing-staff-data.js?v=20261220-staff-perf-1";
import { renderNursingStaffRecordsTable } from "./components/nursing-staff-records-table.js?v=20261220-staff-perf-1";

const $ = id => document.getElementById(id);

const managerRoles = [
        "hospital_admin",
    "hr_manager",
    "nursing_superintendent",
    "deputy_superintendent",
    "assistant_nursing_superintendent"
];

let currentProfile = null;
let allStaff = [];
let allDepartments = [];
let allWards = [];
let allWardAssignments = [];
const staffPhotoUrlCache = new Map();
const staffPhotoUrlPending = new Map();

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
    if (!path) return null;

    const cached = staffPhotoUrlCache.get(path);
    if (cached && cached.expiresAt > Date.now()) return cached.url;
    if (cached) staffPhotoUrlCache.delete(path);

    if (staffPhotoUrlPending.has(path)) return staffPhotoUrlPending.get(path);

    const request = createStaffPhotoUrl(supabase, path)
        .then(url => {
            if (url) staffPhotoUrlCache.set(path, {
                url,
                expiresAt: Date.now() + 55 * 60 * 1000
            });
            return url;
        })
        .finally(() => staffPhotoUrlPending.delete(path));

    staffPhotoUrlPending.set(path, request);
    return request;
}

// =====================================
// LOAD STAFF
// =====================================

async function loadStaff() {
    const records = await fetchNursingStaffRecords(supabase, currentProfile.hospital_id);
    allStaff = records.staff;
    allWardAssignments = records.wardAssignments;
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
        photoUrl: getStaffPhotoUrl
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

        const profile = await getProfile(session);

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
                loadWards(),
                loadStaff()
            ]);
            await renderStaff();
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
