import { getRoleDashboardOverview } from "../../application/use-cases/get-role-dashboard-overview.js";

export function renderOverviewCards(grid, metrics) {
  if (!grid) return;
  grid.replaceChildren();
  metrics.forEach(([label, value, note]) => {
    const card = document.createElement("article");
    card.className = "role-overview-card";
    const title = document.createElement("span");
    title.textContent = label;
    const number = document.createElement("strong");
    number.textContent = String(value);
    const detail = document.createElement("p");
    detail.textContent = note;
    card.append(title, number, detail);
    grid.appendChild(card);
  });
}

export async function initializeRoleDashboardOverview({ supabase, profile }) {
  const allowedRoles = [
    "hospital_admin",
    "deputy_superintendent",
    "assistant_nursing_superintendent",
    "ward_incharge"
  ];
  if (!allowedRoles.includes(profile?.role)) return;
  const section = document.getElementById("role-dashboard-overview");
  const grid = document.getElementById("role-dashboard-cards");
  const message = document.getElementById("role-dashboard-message");
  const description = document.getElementById("role-dashboard-description");
  if (!section || !grid || !message) return;

  section.hidden = false;
  grid.replaceChildren();
  message.textContent = "Loading live dashboard overview...";
  message.className = "form-message info";

  try {
    const overview = await getRoleDashboardOverview({ supabase, profile });
    if (!overview) return;
    renderOverviewCards(grid, overview.metrics);
    if (description) description.textContent = overview.description;
    message.textContent = overview.failures
      ? "Some figures are unavailable because the current role cannot read that data or the request failed."
      : "Overview updated from live hospital records.";
    message.className = overview.failures ? "form-message info" : "form-message success";
  } catch (error) {
    console.error("Role dashboard overview failed:", error);
    grid.replaceChildren();
    message.textContent = "Dashboard overview is temporarily unavailable.";
    message.className = "form-message error";
  }
}
