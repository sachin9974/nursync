import { fetchNsDashboardData } from "../../data/ns-dashboard-repository.js";

/** Nursing Superintendent read-only overview use case. */
export async function getNsDashboardOverview({ supabase, profile, now } = {}) {
  if (profile?.role !== "nursing_superintendent" || profile.is_active !== true || !profile.hospital_id) return null;
  const results = await fetchNsDashboardData({ supabase, hospitalId: profile.hospital_id, now });
  const attendanceRows = results.attendance.error ? [] : (results.attendance.data || []);
  const openAttendanceRows = results.openAttendance.error ? [] : (results.openAttendance.data || []);
  const present = new Set(attendanceRows.map(row => row.nursing_staff_id).filter(Boolean)).size;
  const working = new Set(openAttendanceRows.map(row => row.nursing_staff_id).filter(Boolean)).size;
  const value = result => result.error ? "Unavailable" : (result.count ?? 0);

  const metrics = [
    ["Nursing Staff", value(results.staff), "Registered nursing staff records"],
    ["Departments", value(results.departments), "Active nursing departments"],
    ["Wards", value(results.wards), "Active nursing wards"],
    ["Today's Present", results.attendance.error ? "Unavailable" : present, "Unique staff checked in today"],
    ["Currently Working", results.openAttendance.error ? "Unavailable" : working, "Staff with an open attendance record"],
    ["Pending Attendance Approvals", value(results.pendingAttendance), "Completed attendance entries awaiting review"],
    ["Pending Handover Acknowledgements", value(results.pendingHandoverAcknowledgements), "Patient-wise and ward-wise acknowledgements not yet completed"]
  ];
  const failures = Object.values(results).filter(result => result?.error).length;
  return Object.freeze({ metrics, failures });
}
