// HR Manager dashboard overview: hospital-scoped nursing staff and document counts.
// This module receives authenticated profile and Supabase client from the page shell.
function createHrDashboardOverview() {
  if (document.getElementById("hr-dashboard-overview")) return;

  const section = document.createElement("section");
  section.id = "hr-dashboard-overview";
  section.className = "hr-overview-section";

  const heading = document.createElement("h2");
  heading.textContent = "Staff Overview";

  const description = document.createElement("p");
  description.textContent = "Live counts from this hospital's nursing staff records and document reviews.";

  const grid = document.createElement("div");
  grid.className = "hr-dashboard-cards";
  grid.id = "hr-dashboard-cards";

  const message = document.createElement("p");
  message.id = "hr-dashboard-message";
  message.className = "form-message";
  message.setAttribute("role", "status");
  message.setAttribute("aria-live", "polite");

  section.append(heading, description, grid, message);
  const reviewPanel = document.getElementById("staff-profile-review");
  if (reviewPanel?.parentNode) reviewPanel.parentNode.insertBefore(section, reviewPanel);
}

async function loadHrDashboardOverview({ supabase, profile }) {
  if (profile?.role !== "hr_manager" || !profile.hospital_id) return;

  const grid = document.getElementById("hr-dashboard-cards");
  const message = document.getElementById("hr-dashboard-message");
  if (!grid || !message) return;

  message.textContent = "Loading live staff counts...";
  grid.replaceChildren();

  try {
    const { getHrDashboardOverview } = await import("../../application/use-cases/get-hr-dashboard-overview.js");
    const counts = await getHrDashboardOverview({ supabase, profile });
    if (!counts) return;

    const metrics = [
      ["Total Staff Records", counts.totalStaffRecords, "All nursing staff profiles"],
      ["Active Staff", counts.activeStaff, "Currently marked active"],
      ["Pending Profile Reviews", counts.pendingProfileReviews, "Submitted / under review"],
      ["Approved Profiles", counts.approvedProfiles, "HR-approved profiles"],
      ["Documents To Verify", counts.documentsToVerify, "Not yet marked verified"]
    ];

    metrics.forEach(([label, count, note]) => {
      const card = document.createElement("article");
      card.className = "dashboard-card";
      const title = document.createElement("span");
      title.textContent = label;
      const value = document.createElement("h3");
      value.textContent = String(count);
      const detail = document.createElement("p");
      detail.textContent = note;
      card.append(title, value, detail);
      grid.appendChild(card);
    });

    message.textContent = "Counts updated from this hospital's records.";
    message.className = "form-message success";
  } catch (error) {
    console.error("HR dashboard overview failed:", error);
    message.textContent = error.message || "Unable to load staff overview. Please refresh the dashboard.";
    message.className = "form-message error";
  }
}
export async function initializeHrDashboardOverview({ supabase, profile }) {
  if (profile?.role !== "hr_manager" || !profile.hospital_id) return;
  createHrDashboardOverview();
  await loadHrDashboardOverview({ supabase, profile });
}
