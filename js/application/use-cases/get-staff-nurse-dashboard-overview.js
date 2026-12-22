import { fetchStaffNurseDashboardData } from "../../data/staff-nurse-dashboard-repository.js";

/** Staff Nurse self-service dashboard use case. */
export async function getStaffNurseDashboardOverview({ supabase, profile, now = new Date() } = {}) {
  if (profile?.role !== "staff_nurse" || profile.is_active !== true || !profile.id || !profile.hospital_id) return null;
  const data = await fetchStaffNurseDashboardData({ supabase, profile, now });
  if (!data.staff) return Object.freeze({ linked: false });

  const staff = data.staff;
  const profileStatus = {
    approved: "Verified",
    verified: "Verified",
    submitted: "Pending HR",
    under_review: "Under Review",
    correction_required: "Correction Required",
    rejected: "Correction Required",
    draft: "Not Submitted"
  };
  const rawStatus = (staff.onboarding_status || "").toLowerCase();
  const profileSummary = {
    value: profileStatus[rawStatus] || (staff.approved_at ? "Verified" : "Pending"),
    note: staff.profile_submitted_at ? "Profile submitted for HR verification" : "Complete and submit your profile"
  };

  const myWardRows = data.ward.data;
  const myWard = Array.isArray(myWardRows) ? myWardRows[0] : myWardRows;
  let attendanceSummary;
  if (data.attendance.error) {
    attendanceSummary = { value: "Unavailable", note: "Attendance details could not be loaded." };
  } else {
    const latest = data.attendance.data?.[0];
    const openShift = latest && !latest.check_out_at;
    const latestIsToday = latest && new Date(latest.check_in_at) >= new Date(data.dayStart);
    attendanceSummary = {
      value: openShift ? "Checked In" : latestIsToday ? "Checked Out" : "Not Checked In",
      note: latest?.check_in_at
        ? "Last check-in: " + new Date(latest.check_in_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
        : "No attendance entry found yet today"
    };
  }

  let dutySummary;
  if (data.roster.error) {
    dutySummary = { state: "unavailable", value: "Unavailable", note: "Today's roster could not be loaded." };
  } else if (!data.roster.data) {
    dutySummary = { state: "none", value: "No duty Assigned", note: "No duty assigned for today." };
  } else {
    const roster = data.roster.data;
    const shift = (data.shifts.data || []).find(item => item.id === roster.shift_id);
    const shiftName = roster.status === "off" ? "Weekly Off" : (shift?.shift_name || "Duty Assigned");
    const shiftTime = shift
      ? [shift.start_time, shift.end_time].filter(Boolean).join(" – ") || "Today's schedule"
      : "Today's schedule";
    dutySummary = {
      state: "assigned",
      value: "Duty Assigned",
      note: "Duty assigned for today · " + shiftName + " · " + shiftTime
    };
  }

  const wardId = myWard?.ward_id || staff.ward_id || data.roster.data?.ward_id;
  const wardSummary = !wardId
    ? { value: "Not Assigned", note: "Ward / Unit assignment is pending from your Ward Incharge." }
    : {
        value: myWard?.ward_name || "Ward linked",
        note: myWard?.assignment_source === "permanent_assignment" ? "Your permanent ward / unit" : "Existing ward link"
      };

  if (data.ward.error) throw data.ward.error;
  if (data.shifts.error) throw data.shifts.error;

  return Object.freeze({
    linked: true,
    profile: profileSummary,
    attendance: attendanceSummary,
    duty: dutySummary,
    ward: wardSummary
  });
}
