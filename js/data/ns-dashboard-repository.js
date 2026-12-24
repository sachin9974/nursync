/**
 * Nursing Superintendent aggregate data adapter.
 * Every query is restricted by hospital scope and the active profile's RLS.
 */
export async function fetchNsDashboardData({ supabase, hospitalId, now = new Date() } = {}) {
  if (!supabase || typeof supabase.from !== "function") throw new TypeError("Supabase data adapter is required.");
  if (typeof hospitalId !== "string" || !hospitalId.trim()) throw new Error("Hospital scope is required.");

  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const [staff, departments, wards, attendance, openAttendance, pendingAttendance, pendingHandoverAcknowledgements] = await Promise.all([
    supabase.from("nursing_staff").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
    supabase.from("departments").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId).eq("is_active", true),
    supabase.from("wards").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId).eq("is_active", true),
    supabase.from("staff_attendance").select("nursing_staff_id, check_in_at, check_out_at")
      .eq("hospital_id", hospitalId)
      .gte("check_in_at", start.toISOString())
      .lt("check_in_at", end.toISOString()),
    supabase.from("staff_attendance").select("nursing_staff_id")
      .eq("hospital_id", hospitalId).is("check_out_at", null),
    supabase.from("staff_attendance").select("id", { count: "exact", head: true })
      .eq("hospital_id", hospitalId).eq("approval_status", "pending").not("check_out_at", "is", null),
    supabase.from("nursing_handover_acknowledgements").select("id", { count: "exact", head: true })
      .eq("hospital_id", hospitalId).is("acknowledged_at", null)
  ]);

  return Object.freeze({
    staff, departments, wards, attendance, openAttendance,
    pendingAttendance, pendingHandoverAcknowledgements
  });
}
