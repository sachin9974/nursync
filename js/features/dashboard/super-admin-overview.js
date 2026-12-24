// Super Admin dashboard: aggregate-only, read-only assigned-hospital summary.
// The database RPC derives the hospital from auth.uid(); the browser never supplies a hospital ID.

const SUMMARY_SELECTOR = 'section.dashboard-cards[aria-label="Dashboard summary"]';

let aggregateSummaryCache = null;

async function fetchSuperAdminAggregate(supabase, profile) {
  const cacheKey = `${profile?.id || ""}:${profile?.hospital_id || ""}`;
  if (aggregateSummaryCache?.cacheKey === cacheKey) {
    return aggregateSummaryCache.promise;
  }

  const promise = (async () => {
    const { getSuperAdminAggregateSummary } = await import("../../application/use-cases/get-super-admin-aggregate-summary.js");
    return getSuperAdminAggregateSummary({ supabase, profile });
  })();
  aggregateSummaryCache = { cacheKey, promise };

  try {
    return await promise;
  } catch (error) {
    if (aggregateSummaryCache?.promise === promise) aggregateSummaryCache = null;
    throw error;
  }
}

function addMetricCard(container, label, value, note) {
  const card = document.createElement("article");
  card.className = "dashboard-card";
  const title = document.createElement("span");
  title.textContent = label;
  const number = document.createElement("h3");
  number.textContent = String(Number.isFinite(Number(value)) ? Number(value) : 0);
  const description = document.createElement("p");
  description.textContent = note;
  card.append(title, number, description);
  container.appendChild(card);
}

function showAggregateError(message, error) {
  console.error(message, error);
  const grid = document.querySelector(SUMMARY_SELECTOR);
  const overviewMessage = document.getElementById("super-admin-overview-message");
  if (grid) {
    grid.replaceChildren();
    const note = document.createElement("p");
    note.className = "form-message error";
    note.textContent = "Aggregate dashboard data is temporarily unavailable.";
    grid.appendChild(note);
  }
  if (overviewMessage) {
    overviewMessage.textContent = "Aggregate dashboard data is temporarily unavailable.";
    overviewMessage.className = "form-message error";
  }
}

async function loadSuperAdminDashboardSummary({ supabase, profile }) {
  if (profile?.role !== "super_admin" || !profile.hospital_id) return null;
  const grid = document.querySelector(SUMMARY_SELECTOR);
  if (!grid) {
    console.error("Super Admin dashboard summary container was not found.");
    return null;
  }

  grid.replaceChildren();
  try {
    const summary = await fetchSuperAdminAggregate(supabase, profile);
    const metrics = [
      ["Total Patients", summary.patient_total, "Total patient records in the assigned hospital"],
      ["Nursing Staff", summary.nursing_staff_total, "Total nursing staff records"],
      ["Today's Present", summary.today_present, "Unique staff whose attendance overlaps today, including overnight shifts"],
      ["Currently Working", summary.currently_working, "Staff with an open attendance record now"],
      ["Pending Approval", summary.pending_approval, "Completed attendance requests awaiting review"],
      ["Completed Shifts", summary.completed_shifts, "Shifts checked out today, including overnight shifts"]
    ];
    metrics.forEach(([label, value, note]) => addMetricCard(grid, label, value, note));
    return summary;
  } catch (error) {
    showAggregateError("Super Admin aggregate summary failed:", error);
    return null;
  }
}

async function loadSuperAdminHospitalOverview({ supabase, profile }) {
  if (profile?.role !== "super_admin" || !profile.hospital_id) return;
  const hospitalCard = document.getElementById("super-admin-hospital-card");
  const cards = document.getElementById("super-admin-overview-cards");
  const message = document.getElementById("super-admin-overview-message");
  const breakdown = document.getElementById("super-admin-department-breakdown");
  if (!hospitalCard || !cards || !message || !breakdown) return;

  hospitalCard.textContent = "Assigned hospital — aggregate view only";
  message.textContent = "Loading aggregate counts...";
  message.className = "form-message info";
  cards.replaceChildren();
  cards.hidden = false;
  breakdown.replaceChildren();

  try {
    const summary = await fetchSuperAdminAggregate(supabase, profile);
    const metrics = [
      ["Total Patients", summary.patient_total, "Total patient records in the assigned hospital"],
      ["Nursing Staff", summary.nursing_staff_total, "Total nursing staff records"],
      ["Today's Present", summary.today_present, "Unique staff whose attendance overlaps today, including overnight shifts"],
      ["Currently Working", summary.currently_working, "Staff with an open attendance record now"],
      ["Pending Approvals", summary.pending_approval, "Completed attendance requests awaiting review"],
      ["Completed Shifts", summary.completed_shifts, "Shifts checked out today, including overnight shifts"]
    ];
    metrics.forEach(([label, value, note]) => addMetricCard(cards, label, value, note));

    const heading = document.createElement("h3");
    heading.className = "super-admin-department-heading";
    heading.textContent = "Department-wise Admitted Patient Census";
    breakdown.appendChild(heading);

    const departments = Array.isArray(summary.department_patient_counts)
      ? summary.department_patient_counts
      : [];
    const departmentSummary = document.createElement("p");
    departmentSummary.className = "super-admin-department-total";
    departmentSummary.textContent = "Active departments: " + String(departments.length);
    breakdown.appendChild(departmentSummary);

    if (!departments.length) {
      const empty = document.createElement("p");
      empty.textContent = "No department-wise admitted patient counts are currently available.";
      breakdown.appendChild(empty);
    } else {
      departments.forEach(item => {
        const row = document.createElement("p");
        const department = document.createElement("strong");
        department.textContent = String(item.department_name || "Department");
        const count = document.createElement("span");
        count.textContent = ": " + String(Number(item.patient_count) || 0);
        row.append(department, count);
        breakdown.appendChild(row);
      });
    }
    message.textContent = "Assigned-hospital aggregate overview loaded.";
    message.className = "form-message success";
  } catch (error) {
    console.error("Super Admin aggregate overview failed:", error);
    message.textContent = "Aggregate overview is temporarily unavailable.";
    message.className = "form-message error";
  }
}

function setupSuperAdminNavigation({ supabase, profile }) {
  if (profile?.role !== "super_admin") return;
  const nav = document.getElementById("main-sidebar-nav");
  const welcome = document.querySelector(".welcome-section");
  const summaryGrid = document.querySelector(SUMMARY_SELECTOR);
  const overviewHeading = document.getElementById("super-admin-dashboard-overview-heading");
  const mainSections = [
    welcome,
    overviewHeading,
    summaryGrid,
    ...document.querySelectorAll(".dashboard-content"),
    document.getElementById("hospitals"),
    document.getElementById("hospital-overview"),
    document.getElementById("reports"),
    document.getElementById("settings"),
    document.getElementById("account-management")
  ].filter((section, index, all) => section && all.indexOf(section) === index);

  const showSection = target => {
    mainSections.forEach(section => { section.hidden = true; });

    if (target === "dashboard") {
      if (welcome) welcome.hidden = false;
      if (overviewHeading) overviewHeading.hidden = false;
      if (summaryGrid) summaryGrid.hidden = false;
    } else {
      const selected = document.getElementById(target);
      if (selected) selected.hidden = false;
    }

    nav?.querySelectorAll("a").forEach(link => {
      const href = link.getAttribute("href") || "";
      const hash = href.includes("#") ? href.split("#")[1] : "";
      const active = target === "dashboard"
        ? href === "dashboard.html"
        : hash === target;
      link.classList.toggle("active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });

    if (target === "hospitals") {
      const hospitalCard = document.getElementById("super-admin-hospital-card");
      if (hospitalCard) hospitalCard.textContent = "Assigned hospital — aggregate view only";
    } else if (target === "hospital-overview") {
      loadSuperAdminHospitalOverview({ supabase, profile });
    }
  };

  nav?.querySelectorAll("a").forEach(link => {
    const href = link.getAttribute("href") || "";
    if (href.startsWith("dashboard.html#")) {
      link.addEventListener("click", event => {
        event.preventDefault();
        const target = href.split("#")[1];
        history.replaceState(null, "", "#" + target);
        showSection(target);
      });
    } else if (href === "dashboard.html") {
      link.addEventListener("click", event => {
        event.preventDefault();
        history.replaceState(null, "", "dashboard.html");
        showSection("dashboard");
      });
    }
  });

  const initial = window.location.hash.slice(1);
  showSection(["hospitals", "hospital-overview", "account-management"].includes(initial)
    ? initial
    : "dashboard");
}

export async function initializeSuperAdminDashboard({ supabase, profile }) {
  if (profile?.role !== "super_admin" || !profile.hospital_id) return;
  setupSuperAdminNavigation({ supabase, profile });
  await loadSuperAdminDashboardSummary({ supabase, profile });
}
