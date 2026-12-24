import { setupSharedNavigation } from "./components/shared-navigation.js?v=20261224-navigation-2";
setupSharedNavigation();
import { supabase } from "./core/supabase.js";
import { getSession, getProfile, logout } from "./core/auth.js";
import { setupStaffSidebar } from "./components/nursing-staff-sidebar.js";
import { renderNursingStaffRecordsTable } from "./components/nursing-staff-records-table.js?v=20261220-shared-3";
import {
    fetchDepartments,
    fetchWards,
    fetchNursingStaffRecords,
    getStaffPhotoUrl
} from "./data/nursing-staff-data.js";

const $ = id => document.getElementById(id);
const allowedRoles = [
        "hospital_admin",
    "nursing_superintendent",
    "deputy_superintendent",
    "assistant_nursing_superintendent"
];

let profile = null;
let staff = [];
let departments = [];
let wards = [];
let wardAssignments = [];

const showError = message => {
    const tbody = $("staff-table-body");
    if (!tbody) return;
    tbody.replaceChildren();
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 9;
    cell.textContent = message;
    row.appendChild(cell);
    tbody.appendChild(row);
};

async function renderRecords() {
    await renderNursingStaffRecordsTable({
        tbody: $("staff-table-body"),
        staff,
        departments,
        wards,
        wardAssignments,
        role: profile?.role,
        search: $("staff-search")?.value?.trim() || "",
        filter: $("staff-filter")?.value || "",
        photoUrl: path => getStaffPhotoUrl(supabase, path)
    });
}

async function initialize() {
    try {
        const session = await getSession();
        if (!session) {
            window.location.replace("login.html");
            return;
        }

        profile = await getProfile(session);
        if (profile?.role === "super_admin") { window.location.replace("dashboard.html"); return; }
        if (!profile || profile.is_active === false) {
            await logout();
            window.location.replace("login.html");
            return;
        }

        if (!allowedRoles.includes(profile.role)) {
            window.location.replace("dashboard.html");
            return;
        }

        if (!profile.hospital_id) {
            throw new Error("Hospital account is not configured.");
        }

        setupStaffSidebar(profile);
        const panel = $("nursing-staff-records-panel");
        if (panel) {
            panel.hidden = false;
        }

        $("admin-name").textContent = profile.full_name || "Admin";
        $("admin-role").textContent = profile.role.replaceAll("_", " ");

        // These three hospital-scoped datasets are independent; load them together.
        const [departmentRows, wardRows, records] = await Promise.all([
            fetchDepartments(supabase, profile.hospital_id),
            fetchWards(supabase, profile.hospital_id),
            fetchNursingStaffRecords(supabase, profile.hospital_id)
        ]);

        departments = departmentRows;
        wards = wardRows;
        staff = records.staff;
        wardAssignments = records.wardAssignments;
        await renderRecords();
    } catch (error) {
        console.error("Nursing staff records initialization error:", error);
        showError(error.message || "Unable to load nursing staff records.");
    }
}

$("staff-search")?.addEventListener("input", renderRecords);
$("staff-filter")?.addEventListener("change", renderRecords);

$("logout-button")?.addEventListener("click", async () => {
    try {
        await logout();
        window.location.replace("login.html");
    } catch (error) {
        console.error("Logout error:", error);
    }
});

initialize();
