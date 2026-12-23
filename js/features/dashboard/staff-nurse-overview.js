// Staff Nurse dashboard presentation; data access and business rules live in application layers.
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
    const { getStaffNurseDashboardOverview } = await import("../../application/use-cases/get-staff-nurse-dashboard-overview.js?v=20261223-staff-nurse-dashboard-repair-2");
    const result = await getStaffNurseDashboardOverview({ supabase, profile });
    if (!result) return;

    if (!result.linked) {
      setCard("staff-overview-profile", "Not Linked", result.linkState === "ambiguous" ? "More than one active staff record is linked. Please contact HR." : "Please contact your hospital HR team.");
      setCard("staff-overview-duty", "Not Available", result.linkState === "ambiguous" ? "HR must resolve the duplicate staff link." : "Staff record is not linked.");
      setCard("staff-overview-ward", "Not Assigned", result.linkState === "ambiguous" ? "HR must resolve the duplicate staff link." : "Staff record is not linked.");
      setCard("staff-overview-attendance", "Not Available", result.linkState === "ambiguous" ? "HR must resolve the duplicate staff link." : "Staff record is not linked.");
      return;
    }

    setCard("staff-overview-profile", result.profile.value, result.profile.note);
    setCard("staff-overview-attendance", result.attendance.value, result.attendance.note);
    const dutyValue = document.getElementById("staff-overview-duty");
    dutyValue?.classList.remove("is-duty-assigned", "is-no-duty");
    if (result.duty.state === "assigned") dutyValue?.classList.add("is-duty-assigned");
    if (result.duty.state === "none") dutyValue?.classList.add("is-no-duty");
    setCard("staff-overview-duty", result.duty.value, result.duty.note);
    setCard("staff-overview-ward", result.ward.value, result.ward.note);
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
