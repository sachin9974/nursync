// Staff Nurse dashboard overview: read-only profile, duty, ward and attendance summary.
// Dependencies are injected to keep this feature independent from dashboard page state.
export async function loadStaffDashboardOverview({ supabase, profile }) {
  const overview = document.getElementById("staff-dashboard-overview");
  if (!overview || !profile?.id || !profile?.hospital_id) return;

  overview.hidden = false;
  const setCard = (id, value, note) => {
    const valueNode = document.getElementById(id);
    if (valueNode) valueNode.textContent = value;
    const noteNode = document.getElementById(id + "-note");
    if (noteNode) noteNode.textContent = note;
  };

  try {
    const { data: staff, error: staffError } = await supabase
      .from("nursing_staff")
      .select("id, onboarding_status, profile_submitted_at, approved_at, ward_id")
      .eq("user_id", profile.id)
      .eq("hospital_id", profile.hospital_id)
      .maybeSingle();

    if (staffError) throw staffError;
    if (!staff) {
      setCard("staff-overview-profile", "Not Linked", "Please contact your hospital HR team.");
      setCard("staff-overview-duty", "Not Available", "Staff record is not linked.");
      setCard("staff-overview-ward", "Not Assigned", "Staff record is not linked.");
      setCard("staff-overview-attendance", "Not Available", "Staff record is not linked.");
      return;
    }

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
    setCard(
      "staff-overview-profile",
      profileStatus[rawStatus] || (staff.approved_at ? "Verified" : "Pending"),
      staff.profile_submitted_at ? "Profile submitted for HR verification" : "Complete and submit your profile"
    );

    const now = new Date();
    const dateKey = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();

    // Load the nurse's own ward, attendance and today's roster together.
    const [myWardResult, attendanceResult, rosterResult, shiftsResult] = await Promise.all([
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

    if (myWardResult.error) throw myWardResult.error;
    const myWardRows = myWardResult.data;
    const myWard = Array.isArray(myWardRows) ? myWardRows[0] : myWardRows;

    if (attendanceResult.error) {
      setCard("staff-overview-attendance", "Unavailable", "Attendance details could not be loaded.");
    } else {
      const latest = attendanceResult.data?.[0];
      const openShift = latest && !latest.check_out_at;
      const latestIsToday = latest && new Date(latest.check_in_at) >= new Date(dayStart);
      const attendanceLabel = openShift ? "Checked In" : latestIsToday ? "Checked Out" : "Not Checked In";
      const attendanceNote = latest?.check_in_at
        ? "Last check-in: " + new Date(latest.check_in_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
        : "No attendance entry found yet today";
      setCard("staff-overview-attendance", attendanceLabel, attendanceNote);
    }

    if (rosterResult.error) {
      const dutyValue = document.getElementById("staff-overview-duty");
      dutyValue?.classList.remove("is-duty-assigned", "is-no-duty");
      setCard("staff-overview-duty", "Unavailable", "Today's roster could not be loaded.");
    } else if (!rosterResult.data) {
      const dutyValue = document.getElementById("staff-overview-duty");
      dutyValue?.classList.remove("is-duty-assigned");
      dutyValue?.classList.add("is-no-duty");
      setCard("staff-overview-duty", "No duty Assigned", "No duty assigned for today.");
    } else {
      const roster = rosterResult.data;
      const dutyValue = document.getElementById("staff-overview-duty");
      dutyValue?.classList.remove("is-no-duty");
      dutyValue?.classList.add("is-duty-assigned");
      let shiftName = roster.status === "off" ? "Weekly Off" : "Duty Assigned";
      let shiftTime = "Today's schedule";
      if (roster.shift_id) {
        const shift = (shiftsResult.data || []).find(item => item.id === roster.shift_id);
        if (shift) {
          shiftName = shift.shift_name || shiftName;
          shiftTime = [shift.start_time, shift.end_time].filter(Boolean).join(" – ") || shiftTime;
        }
      }
      setCard(
        "staff-overview-duty",
        "Duty Assigned",
        "Duty assigned for today · " + shiftName + " · " + shiftTime
      );
    }

    // Permanent ward assignment is authoritative; today's roster ward is only a fallback
    // for legacy records that do not yet have a permanent assignment.
    const wardId = myWard?.ward_id || staff.ward_id || rosterResult.data?.ward_id;
    if (!wardId) {
      setCard("staff-overview-ward", "Not Assigned", "Ward / Unit assignment is pending from your Ward Incharge.");
    } else {
      setCard(
        "staff-overview-ward",
        myWard?.ward_name || "Ward linked",
        myWard?.assignment_source === "permanent_assignment"
          ? "Your permanent ward / unit"
          : "Existing ward link"
      );
    }
  } catch (error) {
    console.error("Staff Nurse dashboard overview failed:", error);
    setCard("staff-overview-profile", "Unavailable", "Unable to load your profile status.");
    setCard("staff-overview-attendance", "Unavailable", "Unable to load attendance status.");
    const dutyValue = document.getElementById("staff-overview-duty");
    dutyValue?.classList.remove("is-duty-assigned", "is-no-duty");
    setCard("staff-overview-duty", "Unavailable", "Unable to load today's duty.");
    setCard("staff-overview-ward", "Unavailable", "Unable to load ward assignment.");
  }
}
