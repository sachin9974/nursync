// Hospital Admin: review Nursing Supervisor requests submitted by Nursing Superintendent.
// Existing approval/rejection edge function, hospital scope and rejection validation are retained.
export function initializeSupervisorRequestReview({ supabase, profile, invokeFunction, showMessage, requestsList, requestsMessage, refreshRequestsButton }) {
  if (profile?.role !== "hospital_admin" || !profile.hospital_id || !requestsList || !requestsMessage) return;

async function loadSupervisorRequests() {
  if (profile?.role !== "hospital_admin") return;

  requestsList.replaceChildren();
  showMessage(requestsMessage, "Loading pending requests...");

  try {
    const { data, error } = await supabase
      .from("nursing_role_requests")
      .select("id, full_name, email, mobile, department_id, request_reason, status, created_at")
      .eq("hospital_id", profile.hospital_id)
      .eq("status", "pending")
      .order("created_at", { ascending: true });

    if (error) throw error;

    if (!data || data.length === 0) {
      showMessage(requestsMessage, "No pending supervisor requests.");
      return;
    }

    showMessage(
      requestsMessage,
      `${data.length} pending request(s).`,
      "success"
    );

    data.forEach((request) => {
      const card = document.createElement("article");
      card.className = "supervisor-request-card";

      const heading = document.createElement("h4");
      heading.textContent = request.full_name || "Unnamed applicant";

      const details = document.createElement("p");
      details.textContent =
        `Email: ${request.email || "—"} | Mobile: ${request.mobile || "—"}`;

      const department = document.createElement("p");
      department.textContent =
        `Department ID: ${request.department_id || "—"}`;

      const reason = document.createElement("p");
      reason.textContent =
        `Reason: ${request.request_reason || "—"}`;

      const date = document.createElement("small");
      date.textContent = request.created_at
        ? `Submitted: ${new Date(request.created_at).toLocaleString()}`
        : "";

      const actions = document.createElement("div");
      actions.className = "request-actions";

      const approveButton = document.createElement("button");
      approveButton.type = "button";
      approveButton.textContent = "Approve";

      const rejectButton = document.createElement("button");
      rejectButton.type = "button";
      rejectButton.textContent = "Reject";
      rejectButton.className = "reject-button";

      approveButton.addEventListener("click", () => {
        reviewSupervisorRequest(request.id, "approved", actions);
      });

      rejectButton.addEventListener("click", () => {
        const reasonText = prompt("Enter rejection reason:");

        if (reasonText === null) return;

        if (reasonText.trim().length < 3) {
          alert("Rejection reason must contain at least 3 characters.");
          return;
        }

        reviewSupervisorRequest(
          request.id,
          "rejected",
          actions,
          reasonText.trim()
        );
      });

      actions.append(approveButton, rejectButton);
      card.append(heading, details, department, reason, date, actions);
      requestsList.appendChild(card);
    });

  } catch (error) {
    console.error("Loading supervisor requests failed:", error);
    showMessage(requestsMessage, error.message, "error");
  }
}

// HOSPITAL ADMIN: APPROVE OR REJECT SUPERVISOR REQUEST
async function reviewSupervisorRequest(
  requestId,
  decision,
  actions,
  reason = ""
) {
  if (profile?.role !== "hospital_admin") return;

  const buttons = actions.querySelectorAll("button");
  buttons.forEach((button) => {
    button.disabled = true;
  });

  try {
    const result = await invokeFunction("ha-review-supervisor-request", {
      request_id: requestId,
      decision,
      decision_reason: reason
    });

    showMessage(
      requestsMessage,
      result.message || `Request ${decision} successfully.`,
      "success"
    );

    await loadSupervisorRequests();

  } catch (error) {
    console.error("Supervisor request review failed:", error);
    showMessage(requestsMessage, error.message, "error");

    buttons.forEach((button) => {
      button.disabled = false;
    });
  }
}

refreshRequestsButton?.addEventListener("click", () => {
  if (profile?.role === "hospital_admin") {
    loadSupervisorRequests();
  }
});

  loadSupervisorRequests();
}
