// Nursing Superintendent dashboard: presentation of hospital-scoped aggregates.
export async function loadNsDashboardOverview({ supabase, profile }) {
  const grid = document.getElementById("ns-overview-cards");
  const message = document.getElementById("ns-overview-message");
  if (profile?.role !== "nursing_superintendent" || !profile.hospital_id || !grid || !message) return;

  grid.replaceChildren();
  message.textContent = "Loading live nursing overview...";

  try {
    const { getNsDashboardOverview } = await import("../../application/use-cases/get-ns-dashboard-overview.js");
    const overview = await getNsDashboardOverview({ supabase, profile });
    if (!overview) return;

    overview.metrics.forEach(([label, value, note]) => {
      const card = document.createElement("article");
      card.className = "dashboard-card ns-overview-card";
      const title = document.createElement("span");
      title.textContent = label;
      const number = document.createElement("h3");
      number.textContent = String(value);
      const description = document.createElement("p");
      description.textContent = note;
      card.append(title, number, description);
      grid.appendChild(card);
    });

    message.textContent = overview.failures
      ? "Some live counts could not be loaded due to hospital data access or query restrictions. Unavailable values are shown above."
      : "Overview updated from live hospital records.";
    message.className = overview.failures ? "form-message info" : "form-message success";
  } catch (error) {
    console.error("Nursing Superintendent dashboard overview failed:", error);
    message.textContent = "Unable to load the nursing overview.";
    message.className = "form-message error";
  }
}
