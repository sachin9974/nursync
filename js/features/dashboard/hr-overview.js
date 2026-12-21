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

  const hospitalId = profile.hospital_id;
  const countQuery = (table, configure) => {
    let query = supabase.from(table).select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId);
    return configure ? configure(query) : query;
  };

  try {
    const results = await Promise.all([
      countQuery("nursing_staff"),
      countQuery("nursing_staff", query => query.eq("employment_status", "active")),
      countQuery("nursing_staff", query => query.in("onboarding_status", ["submitted", "under_review"])),
      countQuery("nursing_staff", query => query.eq("onboarding_status", "approved")),
      countQuery("staff_documents", query => query.neq("verification_status", "verified"))
    ]);

    const error = results.find(result => result.error)?.error;
    if (error) throw error;

    const metrics = [
      ["Total Staff Records", results[0].count ?? 0, "All nursing staff profiles"],
      ["Active Staff", results[1].count ?? 0, "Currently marked active"],
      ["Pending Profile Reviews", results[2].count ?? 0, "Submitted / under review"],
      ["Approved Profiles", results[3].count ?? 0, "HR-approved profiles"],
      ["Documents To Verify", results[4].count ?? 0, "Not yet marked verified"]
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
