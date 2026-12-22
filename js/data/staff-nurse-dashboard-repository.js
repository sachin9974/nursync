/**
 * Staff Nurse self-service dashboard data adapter.
 * Each table query is constrained by the verified profile and linked staff ID.
 */
export async function fetchStaffNurseDashboardData({ supabase, profile, now = new Date() } = {}) {
  if (!supabase || typeof supabase.from !== "function" || typeof supabase.rpc !== "function") {
    throw new TypeError("Supabase data adapter is required.");
  }
  if (!profile?.id || !profile?.hospital_id) throw new Error("Authenticated staff scope is required.");

  const { data: staff, error: staffError } = await supabase.from("nursing_staff")
    .select("id, onboarding_status, profile_submitted_at, approved_at, ward_id")
    .eq("user_id", profile.id)
    .eq("hospital_id", profile.hospital_id)
    .maybeSingle();
  if (staffError) throw staffError;
  if (!staff) return Object.freeze({ staff: null });

  const dateKey = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("-");
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();

  const [ward, attendance, roster, shifts] = await Promise.all([
    supabase.rpc("nms_get_my_primary_ward"),
    supabase.from("staff_attendance")
      .select("check_in_at, check_out_at")
      .eq("hospital_id", profile.hospital_id)
      .eq("nursing_staff_id", staff.id)
      .order("check_in_at", { ascending: false })
      .limit(1),
    supabase.from("duty_rosters")
      .select("shift_id, ward_id, status")
      .eq("hospital_id", profile.hospital_id)
      .eq("staff_id", staff.id)
      .eq("duty_date", dateKey)
      .limit(1)
      .maybeSingle(),
    supabase.from("shifts")
      .select("id, shift_name, start_time, end_time")
      .eq("hospital_id", profile.hospital_id)
  ]);

  return Object.freeze({ staff, dayStart, ward, attendance, roster, shifts });
}
