import { fetchStaffNurseDashboardData } from "../../data/staff-nurse-dashboard-repository.js?v=20261223-staff-nurse-dashboard-repair-2";

/** Staff Nurse self-service dashboard use case. */
export async function getStaffNurseDashboardOverview({ supabase, profile, now = new Date() } = {}) {
  if (profile?.role !== "staff_nurse" || profile.is_active !== true || !profile.id || !profile.hospital_id) return null;
  const data = await fetchStaffNurseDashboardData({ supabase, profile, now });
  if (!data.staff) return Object.freeze({ linked: false, linkState: data.linkState || "missing" });

  const staff = data.staff;
  const profileStatus = {
    approved: "Verified", verified: "Verified", submitted: "Pending HR",
    under_review: "Under Review", correction_required: "Correction Required",
    rejected: "Correction Required", draft: "Not Submitted"
  };
  const rawStatus = (staff.onboarding_status || "").toLowerCase();
  const profileSummary = {
    value: profileStatus[rawStatus] || (staff.approved_at ? "Verified" : "Pending"),
    note: staff.profile_submitted_at ? "Profile submitted for HR verification" : "Complete and submit your profile"
  };

  let attendanceSummary;
  if (data.attendance.error) {
    attendanceSummary = { value: "Unavailable", note: "Attendance details could not be loaded." };
  } else {
    const latest = data.attendance.data?.[0];
    const latestIsToday = latest && new Date(latest.check_in_at) >= new Date(data.dayStart);
    const openShiftToday = Boolean(latestIsToday && !latest.check_out_at);
    const previousShiftStillOpen = Boolean(latest && !latestIsToday && !latest.check_out_at);
    attendanceSummary = {
      value: openShiftToday
        ? "Checked In"
        : previousShiftStillOpen
          ? "Previous Shift Open"
          : latestIsToday
            ? "Checked Out"
            : "Not Checked In",
      note: previousShiftStillOpen
        ? "A previous attendance entry is still open. Please contact your manager before checking in."
        : latest?.check_in_at
          ? "Last check-in: " + new Date(latest.check_in_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })
          : "No attendance entry found yet today"
    };
  }

  let dutySummary;
  if (data.roster.error || data.shifts.error) {
    dutySummary = { state: "unavailable", value: "Unavailable", note: "Today's roster or shift details could not be loaded." };
  } else if (!data.roster.data) {
    dutySummary = { state: "none", value: "No duty Assigned", note: "No duty assigned for today." };
  } else {
    const roster = data.roster.data;
    const shift = (data.shifts.data || []).find(item => item.id === roster.shift_id);
    const isOff = [ "off", "weekly_off" ].includes(String(roster.status || "").toLowerCase()) ||
      String(shift?.shift_name || "").toLowerCase() === "off";
    const shiftName = isOff ? "Weekly Off" : (shift?.shift_name || "Duty Assigned");
    const shiftTime = shift
      ? [shift.start_time, shift.end_time].filter(Boolean).map(value => String(value).slice(0, 5)).join(" – ") || "Today's schedule"
      : "Shift timing unavailable";
    dutySummary = {
      state: isOff ? "none" : "assigned",
      value: isOff ? "Weekly Off" : "DUTY ASSIGNED",
      note: "Duty assigned for today · " + shiftName + " · " + shiftTime
    };
  }

  const myWard = data.ward?.data || null;
  const wardId = myWard?.id || staff.ward_id || data.roster.data?.ward_id;
  const wardSummary = data.wardAssignmentError || data.ward?.error
    ? { value: "Unavailable", note: "Ward assignment could not be loaded. Please contact your Ward Incharge." }
    : !wardId
      ? { value: "Not Assigned", note: "Ward / Unit assignment is pending from your Ward Incharge." }
      : {
          value: myWard?.ward_name || "Ward linked",
          note: myWard?.assignment_source === "permanent_assignment" ? "Your permanent ward / unit" : "Existing ward link"
        };

  const countScheduled = result => {
    if (result?.error) return { value: "Unavailable", note: "Roster details could not be loaded." };
    const entries = (result?.data || []).filter(row => String(row.status || "").toLowerCase() === "scheduled");
    return { value: entries.length, note: "Scheduled duty entries in this period" };
  };
  const assignedPatients = data.patientAssignments?.error
    ? { value: "Unavailable", note: "Assigned patient count could not be loaded." }
    : { value: new Set((data.patientAssignments?.data || []).map(row => row.admission_id).filter(Boolean)).size,
        note: "Patients currently assigned to you" };
  const pendingHandover = data.pendingAcknowledgements?.error
    ? { value: "Unavailable", note: "Handover acknowledgement status could not be loaded." }
    : { value: (data.pendingAcknowledgements?.data || []).length,
        note: "Patient-wise / ward-wise acknowledgements awaiting your response" };

  return Object.freeze({
    linked: true, profile: profileSummary, attendance: attendanceSummary,
    duty: dutySummary, ward: wardSummary,
    weeklyDuty: countScheduled(data.weeklyRoster),
    monthlyDuty: countScheduled(data.monthlyRoster),
    assignedPatients, pendingHandover
  });
}
