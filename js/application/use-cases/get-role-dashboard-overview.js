import { fetchRoleDashboardData } from "../../data/role-dashboard-repository.js";

/** Role-specific, read-only dashboard overview. Supabase RLS remains authoritative. */
export async function getRoleDashboardOverview({ supabase, profile, now = new Date() } = {}) {
  const allowedRoles = [
    "hospital_admin",
    "deputy_superintendent",
    "assistant_nursing_superintendent",
    "ward_incharge"
  ];
  if (!allowedRoles.includes(profile?.role) || profile.is_active !== true ||
      !profile.id || !profile.hospital_id) return null;

  const data = await fetchRoleDashboardData({ supabase, profile, now });
  const count = result => result?.error ? "Unavailable" : (result?.count ?? 0);
  const unique = (result, key) => result?.error
    ? "Unavailable"
    : new Set((result?.data || []).map(row => row[key]).filter(Boolean)).size;
  const metrics = [];

  if (profile.role === "ward_incharge") {
    metrics.push(
      ["Assigned Wards", count(data.assignedWards), "Active wards assigned to your account"],
      ["Assigned Nursing Staff", data.assignedStaff?.error ? "Unavailable" : (data.assignedStaff?.data?.length ?? 0), "Nursing staff linked to your assigned wards"],
      ["Active Patients", count(data.admissions), "Current admissions in your assigned wards"],
      ["Staff Scheduled Today", unique({
        data: (data.rosterToday?.data || []).filter(row => String(row.status || "").toLowerCase() === "scheduled"),
        error: data.rosterToday?.error
      }, "staff_id"), "Unique staff scheduled in your assigned wards today"],
      ["Patients Assigned to Staff", unique({
        data: (data.patientAssignments?.data || []).filter(row => String(row.status || "").toLowerCase() === "active"),
        error: data.patientAssignments?.error
      }, "admission_id"), "Active patient-to-nurse assignments in your wards"]
    );
  } else {
    metrics.push(
      ["Nursing Staff", count(data.staff), "Nursing staff records in this hospital"],
      ["Total Patients", count(data.patients), "Registered patient records"],
      ["Active Admissions", count(data.admissions), "Patients currently admitted"],
      ["Departments", count(data.departments), "Active nursing departments"],
      ["Wards", count(data.wards), "Active nursing wards"],
      ["Today's Present", unique(data.todayAttendance, "nursing_staff_id"), "Unique staff checked in today"],
      ["Currently Working", unique(data.openAttendance, "nursing_staff_id"), "Staff with an open attendance record"],
      ["Pending Attendance Approvals", count(data.pendingAttendance), "Completed attendance entries awaiting review"]
    );

    if (profile.role === "hospital_admin") {
      metrics.push(
        ["Pending Staff Profiles", count(data.pendingProfiles), "Submitted profiles awaiting HR / Hospital Admin review"],
        ["Pending Role Requests", count(data.pendingRoleRequests), "Assistant Nursing Superintendent requests awaiting review"],
        ["Pending Invitations", count(data.pendingInvitations), "Invitations not yet accepted"]
      );
    } else {
      metrics.push(
        ["Open Handover Alerts", count(data.openHandoverAlerts), "Unresolved nursing handover alerts"]
      );
    }
  }

  const results = profile.role === "ward_incharge"
    ? [data.assignedWards, data.assignedStaff, data.admissions, data.rosterToday, data.patientAssignments]
    : [data.staff, data.patients, data.admissions, data.departments, data.wards,
      data.todayAttendance, data.openAttendance, data.pendingAttendance,
      data.pendingProfiles, data.pendingRoleRequests, data.pendingInvitations, data.openHandoverAlerts].filter(Boolean);
  return Object.freeze({
    metrics,
    failures: results.filter(result => result?.error).length,
    description: profile.role === "ward_incharge"
      ? "Live overview of your assigned wards, nursing staff, patients and today's roster."
      : profile.role === "hospital_admin"
        ? "Live hospital-wide nursing, patient, attendance and account-request summary."
        : "Live hospital-wide nursing, patient, attendance and handover summary."
  });
}
