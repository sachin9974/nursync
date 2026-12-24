import { renderRoleSidebar } from "./role-sidebar-renderer.js?v=20261224-menu-stability-2";

const $ = id => document.getElementById(id);

function setupStaffSidebar(profile) {
    const nav = document.querySelector(".sidebar-nav");
    if (!nav) return;

    const role = String(profile?.role || "").trim().toLowerCase();
    renderRoleSidebar(nav, role);

    if (role === "hospital_admin" || role === "hr_manager") {
        const workspaceMenu = $("hr-workspace-menu");
        const staffRecordsPanel = $("nursing-staff-records-panel");
        const hrIntro = $("hr-management-intro");
        if (workspaceMenu) workspaceMenu.hidden = false;
        if (hrIntro) hrIntro.hidden = false;
        if (staffRecordsPanel) staffRecordsPanel.hidden = true;
    }

    if (role === "hr_manager") {
        ["hr-id-creation", "reserved-employee-ids-panel", "document-verification"].forEach(id => {
            const panel = $(id);
            if (panel) panel.hidden = true;
        });
    }
}

export { setupStaffSidebar };
