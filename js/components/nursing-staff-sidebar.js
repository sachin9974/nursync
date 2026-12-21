import { renderRoleSidebar } from "./role-sidebar-renderer.js?v=hybrid-menu-20261221-3";

const $ = id => document.getElementById(id);

function setupStaffSidebar(profile) {
    const sidebar = document.querySelector(".sidebar");
    const toggle = document.querySelector(".sidebar-toggle");
    const nav = sidebar?.querySelector(".sidebar-nav");
    if (!sidebar || !toggle || !nav) return;

    const role = String(profile?.role || "").trim().toLowerCase();

    // Shared renderer + role-specific menu configuration.
    renderRoleSidebar(nav, role);

    if (role === "super_admin") {
        ["hr-id-creation", "reserved-employee-ids-panel", "document-verification"].forEach(id => {
            const panel = $(id);
            if (panel) panel.hidden = true;
        });
        const subtitle = document.querySelector(".dashboard-header p");
        if (subtitle) subtitle.textContent = "View-only nursing staff records for your assigned hospital";
    }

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

export { setupStaffSidebar };
