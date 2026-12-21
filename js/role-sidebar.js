import { renderRoleSidebar } from "./components/role-sidebar-renderer.js?v=hybrid-menu-20261221-3";

const CONFIGURED_ROLES = [
  "super_admin",
  "hospital_admin",
  "hr_manager",
  "nursing_superintendent",
  "deputy_superintendent",
  "nursing_supervisor",
  "ward_incharge",
  "staff_nurse"
];

export function applyRoleSidebar(profile) {
  const role = String(profile?.role || "").trim().toLowerCase();
  const nav = document.querySelector(".sidebar-nav");
  if (!nav || !CONFIGURED_ROLES.includes(role)) return false;
  return renderRoleSidebar(nav, role);
}
