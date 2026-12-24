import { getHrDashboardOverview } from "../../application/use-cases/get-hr-dashboard-overview.js";
import { renderOverviewCards } from "./role-overview.js";

/** HR home shows concise workforce totals only. Workflow queues stay in their own workspaces. */
export async function initializeHrDashboardOverview({ supabase, profile }) {
  if (profile?.role !== "hr_manager" || profile.is_active !== true || !profile.hospital_id) return;

  const section = document.getElementById("role-dashboard-overview");
  const grid = document.getElementById("role-dashboard-cards");
  const message = document.getElementById("role-dashboard-message");
  const description = document.getElementById("role-dashboard-description");
  if (!section || !grid || !message) return;

  section.hidden = false;
  grid.replaceChildren();
  message.textContent = "Loading HR overview...";
  message.className = "form-message info";
  if (description) {
    description.textContent = "Workforce summary for this hospital.";
  }

  try {
    const counts = await getHrDashboardOverview({ supabase, profile });
    if (!counts) return;

    const metrics = [
      ["Total Staff Records", counts.totalStaffRecords, "Nursing staff profiles"],
      ["Active Staff", counts.activeStaff, "Currently active staff"],
      ["Approved Profiles", counts.approvedProfiles, "HR-approved profiles"]
    ];

    renderOverviewCards(grid, metrics);
    message.textContent = "HR overview updated from this hospital's records.";
    message.className = "form-message success";
  } catch (error) {
    console.error("HR dashboard overview failed:", error);
    grid.replaceChildren();
    message.textContent = "HR overview is temporarily unavailable.";
    message.className = "form-message error";
  }
}
