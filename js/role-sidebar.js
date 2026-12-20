import { getProfile } from "./auth.js";

const NS_MENU = [
  ["Dashboard", "dashboard.html"],
  ["Nursing Staff", "nursing_staff.html"],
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

function applyNursingSuperintendentSidebar() {
  const nav = document.querySelector(".sidebar-nav");
  if (!nav) return;

  const currentPath = window.location.pathname.split("/").pop() || "dashboard.html";
  const currentHash = window.location.hash;

  nav.replaceChildren();
  for (const [label, href] of NS_MENU) {
    const link = document.createElement("a");
    link.href = href;
    link.textContent = label;
    const [targetPath, targetHash = ""] = href.split("#");
    const isActive = targetPath === currentPath &&
      (targetHash ? currentHash === "#" + targetHash : !currentHash);
    if (isActive) {
      link.classList.add("active");
      link.setAttribute("aria-current", "page");
    }
    nav.appendChild(link);
  }
}

try {
  const profile = await getProfile();
  const role = String(profile?.role || "").trim().toLowerCase();
  if (role === "nursing_superintendent") {
    applyNursingSuperintendentSidebar();
  } else if (role === "hr_manager") {
    const staffLink = document.querySelector('.sidebar-nav a[href="nursing_staff.html"]');
    if (staffLink) staffLink.textContent = "Staff Management";
  }
} catch (error) {
  console.warn("Role sidebar could not be applied:", error);
}
