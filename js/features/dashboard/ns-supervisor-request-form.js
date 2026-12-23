import { getNsRequestDepartments, getOwnSupervisorRequests } from "../../application/use-cases/nursing-leadership-workflows.js";
// Nursing Superintendent: choose a real active department from the current hospital.
export function buildNsDepartmentOptions(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter(row => row && row.id && row.name && row.is_active !== false)
    .map(row => ({
      value: String(row.id),
      label: String(row.name).trim()
    }))
    .filter(option => option.label);
}

export function buildNsSupervisorRequestRows(rows) {
  return (Array.isArray(rows) ? rows : []).map(row => ({
    id: String(row.request_id || ""),
    name: String(row.full_name || "Assistant Nursing Superintendent request"),
    email: String(row.email || ""),
    department: String(row.requested_department || "Department unavailable"),
    reason: String(row.request_reason || ""),
    decision: String(row.decision_reason || ""),
    createdAt: row.created_at || null,
    reviewedAt: row.reviewed_at || null,
    status: ({
      pending: "Awaiting Hospital Admin",
      approved: "Approved",
      rejected: "Rejected",
      cancelled: "Cancelled"
    })[String(row.request_status || "").toLowerCase()] || String(row.request_status || "Unknown")
  }));
}

export function initializeNsSupervisorRequestForm({ supabase, profile, form }) {
  if (
    profile?.role !== "nursing_superintendent" ||
    !profile.hospital_id ||
    !form
  ) return;

  const select = form.querySelector("#sr-department");
  const submit = form.querySelector('button[type="submit"]');
  if (!select || !submit) return;

  const status = document.createElement("p");
  status.className = "form-message";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  select.insertAdjacentElement("afterend", status);

  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "secondary-button";
  retry.textContent = "Retry Department List";
  retry.hidden = true;
  status.insertAdjacentElement("afterend", retry);

  async function loadDepartments() {
    select.disabled = true;
    submit.disabled = true;
    retry.hidden = true;
    select.replaceChildren();
    const loading = document.createElement("option");
    loading.value = "";
    loading.textContent = "Loading hospital departments...";
    select.appendChild(loading);
    status.textContent = "Loading active departments for your hospital...";

    try {
      const data = await getNsRequestDepartments({ supabase, profile });

      const options = buildNsDepartmentOptions(data);

      select.replaceChildren();
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = options.length
        ? "Select Department"
        : "No active departments available";
      select.appendChild(placeholder);

      options.forEach(item => {
        const option = document.createElement("option");
        option.value = item.value;
        option.textContent = item.label;
        select.appendChild(option);
      });

      if (options.length) {
        select.disabled = false;
        submit.disabled = false;
        status.textContent = "Select the department for this assistant nursing superintendent request.";
      } else {
        status.textContent = "No active departments found in this hospital. Add a department before submitting a assistant nursing superintendent request.";
      }
    } catch (error) {
      console.error("Loading NS assistant nursing superintendent departments failed:", error);
      select.replaceChildren();
      const unavailable = document.createElement("option");
      unavailable.value = "";
      unavailable.textContent = "Department list unavailable";
      select.appendChild(unavailable);
      status.textContent = "Could not load departments. Retry the department list before submitting.";
      retry.hidden = false;
    }
  }

  retry.addEventListener("click", loadDepartments);
  loadDepartments();

  const history = document.createElement("section");
  history.className = "account-form ns-assistant-nursing-superintendent-request-history";
  const historyHeading = document.createElement("h3");
  historyHeading.textContent = "Your Assistant Nursing Superintendent Requests";
  const historyStatus = document.createElement("p");
  historyStatus.className = "form-message";
  historyStatus.setAttribute("role", "status");
  historyStatus.setAttribute("aria-live", "polite");
  const historyList = document.createElement("div");
  historyList.className = "ns-assistant-nursing-superintendent-request-list";
  const refreshHistory = document.createElement("button");
  refreshHistory.type = "button";
  refreshHistory.className = "secondary-button";
  refreshHistory.textContent = "Refresh Requests";
  history.append(historyHeading, historyStatus, refreshHistory, historyList);
  form.insertAdjacentElement("afterend", history);

  async function loadRequests() {
    historyList.replaceChildren();
    historyStatus.textContent = "Loading your requests...";
    refreshHistory.disabled = true;
    try {
      const data = await getOwnSupervisorRequests({ supabase, profile });
      const rows = buildNsSupervisorRequestRows(data);
      historyList.replaceChildren();
      if (!rows.length) {
        historyStatus.textContent = "You have not submitted a Assistant Nursing Superintendent request yet.";
        return;
      }
      historyStatus.textContent = rows.length + " recent request(s).";
      rows.forEach(row => {
        const card = document.createElement("article");
        card.className = "ns-assistant-nursing-superintendent-request-row";
        const heading = document.createElement("h4");
        heading.textContent = row.name;
        const detail = document.createElement("p");
        detail.textContent = row.email + " · " + row.department;
        const state = document.createElement("p");
        state.textContent = "Status: " + row.status;
        card.append(heading, detail, state);
        if (row.reason) {
          const reason = document.createElement("p");
          reason.textContent = "Reason: " + row.reason;
          card.appendChild(reason);
        }
        if (row.decision) {
          const decision = document.createElement("p");
          decision.textContent = "Hospital Admin note: " + row.decision;
          card.appendChild(decision);
        }
        if (row.createdAt) {
          const created = document.createElement("p");
          created.textContent = "Submitted: " + new Date(row.createdAt).toLocaleString();
          card.appendChild(created);
        }
        historyList.appendChild(card);
      });
    } catch (error) {
      console.error("NS assistant nursing superintendent request history failed:", error);
      historyStatus.textContent = "Request history could not be loaded. Refresh and try again.";
    } finally {
      refreshHistory.disabled = false;
    }
  }

  refreshHistory.addEventListener("click", loadRequests);
  loadRequests();
  return loadRequests;
}
