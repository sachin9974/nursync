// Central role menu definitions. Page actions and authorization stay in their page modules.
export const ROLE_MENUS = Object.freeze({
  super_admin: [
    ["Dashboard", "dashboard.html"],
    ["Hospitals", "dashboard.html#hospitals"],
    ["Hospital Overview", "dashboard.html#hospital-overview"],
    ["User Account Management", "dashboard.html#account-management", { id: "account-nav" }],
  ],
  hospital_admin: [
    ["Dashboard", "dashboard.html"],
    ["Attendance", "attendance.html"],
    ["Duty Roster", "duty_roster.html"],
    ["Patients", "patients.html"],
    ["Nursing Handover", "nursing-handover.html", { id: "nursing-handover-nav" }],
    ["Wards / Units", "nursing-department.html#wards"],
    ["Reports", "dashboard.html#reports"],
    ["Settings", "dashboard.html#settings"],
    ["Staff Profile Verification", "dashboard.html#staff-profile-review", { id: "staff-profile-review-nav" }],
    ["User Account Management", "dashboard.html#account-management", { id: "account-nav" }],
    ["Nursing Staff", "nursing_staff.html"],
    ["Departments & Wards", "nursing-department.html"]
  ],
  hr_manager: [
    ["Dashboard", "dashboard.html"],
    ["Create Employee", "hr-create-employee.html"],
    ["Reserve Employee", "hr-reserved-employee-ids.html"],
    ["Document Verification", "hr-document-verification.html"],
    ["Nursing Profile", "nursing_profile.html"],
    ["Staff Profile Verification", "dashboard.html#staff-profile-review", { id: "staff-profile-review-nav" }],
    ["Attendance", "attendance.html"],
    ["Settings", "dashboard.html#settings"]
  ],
  nursing_superintendent: [
    ["Dashboard", "dashboard.html"],
    ["Nursing Staff", "nursing_staff.html"],
    ["Patients", "patients.html"],
    ["Departments & Wards", "nursing-department.html"],
    ["Attendance", "attendance.html"],
    ["Duty Roster", "duty_roster.html"],
    ["Leave & Other Work", "dashboard.html#leave-other-work"],
    ["Nursing Handover", "nursing-handover.html", { id: "nursing-handover-nav" }],
    ["User Account Management", "dashboard.html#account-management", { id: "account-nav" }],
    ["Reports", "dashboard.html#reports"],
    ["Settings", "dashboard.html#settings"]
  ],
  deputy_superintendent: [
    ["Dashboard", "dashboard.html"],
    ["Attendance", "attendance.html"],
    ["Duty Roster", "duty_roster.html"],
    ["Patients", "patients.html"],
    ["Nursing Handover", "nursing-handover.html", { id: "nursing-handover-nav" }],
    ["Wards / Units", "nursing-department.html#wards"],
    ["Reports", "dashboard.html#reports"],
    ["Settings", "dashboard.html#settings"],
    ["Nursing Staff", "nursing_staff.html"],
    ["Departments & Wards", "nursing-department.html"]
  ],
  assistant_nursing_superintendent: [
    ["Dashboard", "dashboard.html"],
    ["Attendance", "attendance.html"],
    ["Duty Roster", "duty_roster.html"],
    ["Patients", "patients.html"],
    ["Nursing Handover", "nursing-handover.html", { id: "nursing-handover-nav" }],
    ["Wards / Units", "nursing-department.html#wards"],
    ["Reports", "dashboard.html#reports"],
    ["Settings", "dashboard.html#settings"],
    ["Nursing Staff", "nursing_staff.html"],
    ["Departments & Wards", "nursing-department.html"]
  ],
  ward_incharge: [
    ["Dashboard", "dashboard.html"],
    ["Ward Patients", "patients.html"],
    ["Patient Assignment", "patient-assignment.html", { id: "patient-assignment-nav" }],
    ["Staff Ward Assignment", "staff-ward-assignment.html", { id: "staff-ward-assignment-nav" }],
    ["Duty Roster", "duty_roster.html"],
    ["Settings", "dashboard.html#settings"]
  ],
  staff_nurse: [
    ["Dashboard", "dashboard.html"],
    ["My Profile", "dashboard.html#staff-onboarding", { id: "staff-profile-nav" }],
    ["Attendance", "attendance.html"],
    ["Patients", "patients.html"],
    ["My Assigned Patients", "my-assigned-patients.html"],
    ["Duty Roster", "duty_roster.html"],
    ["Nursing Handover", "nursing-handover.html", { id: "nursing-handover-nav" }],
    ["Settings", "dashboard.html#settings"]
  ]
});

export function getRoleMenu(role) {
  return ROLE_MENUS[String(role || "").trim().toLowerCase()] || null;
}
