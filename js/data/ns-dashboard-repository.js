/**
 * Nursing Superintendent aggregate data adapter.
 * Every query is restricted to the verified profile's hospital.
 */
export async function fetchNsDashboardData({ supabase, hospitalId, now = new Date() } = {}) {
  if (!supabase || typeof supabase.from !== "function") throw new TypeError("Supabase data adapter is required.");
  if (typeof hospitalId !== "string" || !hospitalId.trim()) throw new Error("Hospital scope is required.");

  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const [staff, departments, wards, attendance] = await Promise.all([
    supabase.from("nursing_staff").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
    supabase.from("departments").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
    supabase.from("wards").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
    supabase.from("staff_attendance").select("nursing_staff_id, check_out_at")
      .eq("hospital_id", hospitalId)
      .gte("check_in_at", start.toISOString())
      .lt("check_in_at", end.toISOString())
  ]);

  return Object.freeze({ staff, departments, wards, attendance });
}
