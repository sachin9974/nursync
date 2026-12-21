// Central role menu definitions. Page actions and authorization stay in their page modules.
export const ROLE_MENUS = Object.freeze({
  super_admin: [
    ["Dashboard", "dashboard.html"],
    ["Hospitals", "dashboard.html#hospitals"],
    ["Hospital Overview", "dashboard.html#hospital-overview"],
    ["Reports", "dashboard.html#reports"],
    ["Settings", "dashboard.html#settings"],
    ["User Account Management", "dashboard.html#account-management", { id: "account-nav" }],
    ["Patients", "patients.html"],
    ["Attendance", "attendance.html"]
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
    ["Nursing Profile", "nursing_profile.html"],
    ["Departments & Wards", "nursing-department.html"]
  ],
  hr_manager: [
    ["Dashboard", "dashboard.html"],
    ["Create Employee", "hr-create-employee.html"],
    ["Reserve Employee", "hr-reserved-employee-ids.html"],
    ["Document Verification", "hr-document-verification.html"],
    ["Nursing Profile", "nursing_profile.html"],
    ["Staff Profile Verification", "dashboard.html#staff-profile-review", { id: "staff-profile-review-nav" }],
    ["Attendance", "attendance.html"]
  ],
  nursing_superintendent: [
    ["Dashboard", "dashboard.html"],
    ["Nursing Staff", "nursing_staff.html"],
    ["Patients", "patients.html"],
    ["Departments & Wards", "nursing-department.html"],
    ["Attendance", "attendance.html"],
    ["Duty Roster", "duty_roster.html"],
    ["Leave & Other Work", "dashboard.html#leave-other-work"],
    ["Nursing Handover", "nursing-handover.html"],
    ["User Account Management", "dashboard.html#account-management", { id: "account-nav" }],
    ["Reports", "dashboard.html#reports"],
    ["Profile / Settings", "dashboard.html#settings"]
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
    ["Nursing Profile", "nursing_profile.html"],
    ["Departments & Wards", "nursing-department.html"]
  ],
  nursing_supervisor: [
    ["Dashboard", "dashboard.html"],
    ["Attendance", "attendance.html"],
    ["Duty Roster", "duty_roster.html"],
    ["Patients", "patients.html"],
    ["Nursing Handover", "nursing-handover.html", { id: "nursing-handover-nav" }],
    ["Wards / Units", "nursing-department.html#wards"],
    ["Reports", "dashboard.html#reports"],
    ["Settings", "dashboard.html#settings"],
    ["Nursing Staff", "nursing_staff.html"],
    ["Nursing Profile", "nursing_profile.html"],
    ["Departments & Wards", "nursing-department.html"]
  ],
  ward_incharge: [
    ["Dashboard", "dashboard.html"],
    ["Attendance", "attendance.html"],
    ["Duty Roster", "duty_roster.html"],
    ["Patients", "patients.html"],
    ["Wards / Units", "nursing-department.html#wards"],
    ["Reports", "dashboard.html#reports"],
    ["Settings", "dashboard.html#settings"],
    ["Nursing Staff", "nursing_staff.html"],
    ["Nursing Profile", "nursing_profile.html"],
    ["Departments & Wards", "nursing-department.html"],
    ["Staff Ward Assignment", "staff-ward-assignment.html", { id: "staff-ward-assignment-nav" }],
    ["Patient Assignment", "patient-assignment.html", { id: "patient-assignment-nav" }]
  ],
  staff_nurse: [
    ["Dashboard", "dashboard.html"],
    ["My Profile", "dashboard.html#staff-onboarding", { id: "staff-profile-nav" }],
    ["Attendance", "attendance.html"],
    ["Duty Roster", "duty_roster.html"],
    ["My Assigned Patients", "my-assigned-patients.html"],
    ["Nursing Handover", "nursing-handover.html", { id: "nursing-handover-nav" }],
    ["Wards / Units", "nursing-department.html#wards", { disabled: true }],
    ["Reports", "dashboard.html#reports"],
    ["Settings", "dashboard.html#settings"]
  ]
});

export function getRoleMenu(role) {
  return ROLE_MENUS[String(role || "").trim().toLowerCase()] || null;
}
