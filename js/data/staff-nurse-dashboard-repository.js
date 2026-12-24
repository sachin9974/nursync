/**
 * Staff Nurse self-service dashboard data adapter.
 * Reads only the authenticated nurse's hospital and linked staff records.
 * Does not depend on the SECURITY DEFINER primary-ward RPC.
 */
function indiaDateParts(now) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const dateKey = `${values.year}-${values.month}-${values.day}`;
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = date.getUTCDay() || 7;
  const weekStartDate = new Date(Date.UTC(year, month - 1, day - weekday + 1));
  const weekEndDate = new Date(Date.UTC(year, month - 1, day - weekday + 7));
  const monthStartDate = new Date(Date.UTC(year, month - 1, 1));
  const monthEndDate = new Date(Date.UTC(year, month, 0));
  const key = value => value.getUTCFullYear() + "-" +
    String(value.getUTCMonth() + 1).padStart(2, "0") + "-" +
    String(value.getUTCDate()).padStart(2, "0");
  return {
    dateKey,
    dayStart: new Date(`${dateKey}T00:00:00+05:30`).toISOString(),
    weekStart: key(weekStartDate),
    weekEnd: key(weekEndDate),
    monthStart: key(monthStartDate),
    monthEnd: key(monthEndDate)
  };
}

export async function fetchStaffNurseDashboardData({ supabase, profile, now = new Date() } = {}) {
  if (!supabase || typeof supabase.from !== "function") throw new TypeError("Supabase data adapter is required.");
  if (!profile?.id || !profile?.hospital_id) throw new Error("Authenticated staff scope is required.");

  const { data: staffRows, error: staffError } = await supabase.from("nursing_staff")
    .select("id, onboarding_status, profile_submitted_at, approved_at, ward_id, employment_status")
    .eq("user_id", profile.id)
    .eq("hospital_id", profile.hospital_id)
    .limit(2);
  if (staffError) throw staffError;

  // Older valid staff rows may have a NULL employment_status; treat that as active,
  // consistently with the attendance and roster repositories.
  const activeStaff = (staffRows || []).filter(row => (row.employment_status || "active") === "active");
  if (activeStaff.length !== 1) {
    return Object.freeze({ staff: null, linkState: activeStaff.length > 1 ? "ambiguous" : "missing" });
  }
  const staff = activeStaff[0];

  const { dateKey, dayStart, weekStart, weekEnd, monthStart, monthEnd } = indiaDateParts(now);
  const [wardAssignments, attendance, roster, shifts, weeklyRoster, monthlyRoster, patientAssignments, pendingAcknowledgements] = await Promise.all([
    supabase.from("nursing_staff_ward_assignments")
      .select("ward_id, assignment_type, effective_from, effective_to, created_at")
      .eq("hospital_id", profile.hospital_id)
      .eq("nursing_staff_id", staff.id)
      .eq("assignment_type", "primary")
      .eq("is_active", true)
      .lte("effective_from", dateKey)
      .or(`effective_to.is.null,effective_to.gte.${dateKey}`)
      .order("effective_from", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1),
    supabase.from("staff_attendance").select("check_in_at, check_out_at")
      .eq("hospital_id", profile.hospital_id).eq("nursing_staff_id", staff.id)
      .order("check_in_at", { ascending: false }).limit(1),
    supabase.from("duty_rosters").select("shift_id, ward_id, status")
      .eq("hospital_id", profile.hospital_id).eq("staff_id", staff.id)
      .eq("duty_date", dateKey).limit(1).maybeSingle(),
    supabase.from("shifts").select("id, shift_name, start_time, end_time")
      .eq("hospital_id", profile.hospital_id),
    supabase.from("duty_rosters").select("id, status")
      .eq("hospital_id", profile.hospital_id).eq("staff_id", staff.id)
      .gte("duty_date", weekStart).lte("duty_date", weekEnd),
    supabase.from("duty_rosters").select("id, status")
      .eq("hospital_id", profile.hospital_id).eq("staff_id", staff.id)
      .gte("duty_date", monthStart).lte("duty_date", monthEnd),
    supabase.from("nursing_patient_assignments").select("admission_id")
      .eq("hospital_id", profile.hospital_id).eq("nursing_staff_id", staff.id)
      .eq("status", "active"),
    supabase.from("nursing_handover_acknowledgements").select("id")
      .eq("hospital_id", profile.hospital_id).eq("receiving_staff_id", staff.id)
      .is("acknowledged_at", null)
  ]);

  const assignment = wardAssignments.data?.[0] || null;
  const wardId = assignment?.ward_id || staff.ward_id || roster.data?.ward_id || null;
  let ward = { data: null, error: null };
  if (!wardAssignments.error && wardId) {
    ward = await supabase.from("wards").select("id, ward_name")
      .eq("id", wardId).eq("hospital_id", profile.hospital_id)
      .eq("is_active", true).maybeSingle();
  }

  if (ward.data) {
    ward.data = { ...ward.data, assignment_source: assignment ? "permanent_assignment" : "legacy_staff_record" };
  }

  return Object.freeze({
    staff, dayStart, ward,
    wardAssignmentError: wardAssignments.error || null,
    attendance, roster, shifts, weeklyRoster, monthlyRoster,
    patientAssignments, pendingAcknowledgements
  });
}
