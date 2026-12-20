const $ = id => document.getElementById(id);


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

    if (String(profile?.role || "").trim().toLowerCase() === "hospital_admin") {
        const workspaceMenu = $("hr-workspace-menu");
        const staffRecordsPanel = $("nursing-staff-records-panel");
        const hrIntro = $("hr-management-intro");
        if (workspaceMenu) workspaceMenu.hidden = false;
        if (hrIntro) hrIntro.hidden = false;
        if (staffRecordsPanel) staffRecordsPanel.hidden = true;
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

export { setupStaffSidebar };
