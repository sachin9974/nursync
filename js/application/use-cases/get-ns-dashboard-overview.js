import { fetchNsDashboardData } from "../../data/ns-dashboard-repository.js";

/** Nursing Superintendent read-only overview use case. */
export async function getNsDashboardOverview({ supabase, profile, now } = {}) {
  if (profile?.role !== "nursing_superintendent" || profile.is_active !== true || !profile.hospital_id) return null;
  const results = await fetchNsDashboardData({ supabase, hospitalId: profile.hospital_id, now });
  const attendanceRows = results.attendance.error ? [] : (results.attendance.data || []);
  const present = new Set(attendanceRows.map(row => row.nursing_staff_id).filter(Boolean)).size;
  const working = attendanceRows.filter(row => !row.check_out_at).length;
  const metrics = [
    ["Nursing Staff", results.staff.error ? "Unavailable" : (results.staff.count ?? 0), "Registered nursing staff records"],
    ["Departments", results.departments.error ? "Unavailable" : (results.departments.count ?? 0), "Registered nursing departments"],
    ["Wards", results.wards.error ? "Unavailable" : (results.wards.count ?? 0), "Registered nursing wards"],
    ["Today's Present", results.attendance.error ? "Unavailable" : present, "Unique staff checked in today"],
    ["Currently Working", results.attendance.error ? "Unavailable" : working, "Open attendance records today"]
  ];
  return Object.freeze({
    metrics,
    failures: [results.staff, results.departments, results.wards, results.attendance].filter(result => result.error).length
  });
}
