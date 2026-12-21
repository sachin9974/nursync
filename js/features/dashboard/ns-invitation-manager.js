// Hospital Admin: view active Nursing Superintendent invitations and retry delivery.
// Retry uses the existing edge function and never creates a duplicate invitation.
export function initializeNsInvitationManager({ supabase, profile, showMessage, invokeFunction, supervisorRequestsPanel }) {
  if (profile?.role !== "hospital_admin" || !profile.hospital_id || !supervisorRequestsPanel) return null;

  let nsInvitationPanel = null;
  let nsInvitationList = null;
  let nsInvitationMessage = null;

function createNsInvitationPanel() {
  if (nsInvitationPanel) return;

  nsInvitationPanel = document.createElement("div");
  nsInvitationPanel.className = "account-form";

  const heading = document.createElement("h3");
  heading.textContent = "Existing Nursing Superintendent Invitations";

  const description = document.createElement("p");
  description.textContent =
    "Check existing invitations and retry email delivery without creating a duplicate invitation.";

  nsInvitationMessage = document.createElement("p");
  nsInvitationMessage.className = "form-message";
  nsInvitationMessage.setAttribute("aria-live", "polite");

  nsInvitationList = document.createElement("div");

  const refreshButton = document.createElement("button");
  refreshButton.type = "button";
  refreshButton.className = "secondary-button";
  refreshButton.textContent = "Refresh Invitations";

  refreshButton.addEventListener("click", loadNsInvitations);

  nsInvitationPanel.append(
    heading,
    description,
    refreshButton,
    nsInvitationMessage,
    nsInvitationList
  );

  supervisorRequestsPanel.parentNode.insertBefore(
    nsInvitationPanel,
    supervisorRequestsPanel
  );
}

// LOAD EXISTING NURSING SUPERINTENDENT INVITATIONS
async function loadNsInvitations() {
  if (profile?.role !== "hospital_admin") return;
  if (!nsInvitationList) return;

  nsInvitationList.replaceChildren();
  showMessage(nsInvitationMessage, "Loading invitations...");

  try {
    const { data, error } = await supabase
      .from("user_invitations")
      .select("id, full_name, email, status, expires_at, created_at")
      .eq("hospital_id", profile.hospital_id)
      .eq("role", "nursing_superintendent")
      .eq("status", "invited")
      .order("created_at", { ascending: false })
      .limit(10);

    if (error) throw error;

    if (!data || data.length === 0) {
      showMessage(
        nsInvitationMessage,
        "No active Nursing Superintendent invitations."
      );
      return;
    }

    showMessage(
      nsInvitationMessage,
      `${data.length} active invitation(s).`
    );

    data.forEach((invitation) => {
      const card = document.createElement("article");
      card.className = "supervisor-request-card";

      const heading = document.createElement("h4");
      heading.textContent = invitation.full_name || "Nursing Superintendent";

      const email = document.createElement("p");
      email.textContent = `Email: ${invitation.email || "—"}`;

      const expiry = document.createElement("p");
      expiry.textContent = invitation.expires_at
        ? `Expires: ${new Date(invitation.expires_at).toLocaleString()}`
        : "Expiry information unavailable";

      const status = document.createElement("p");
      status.textContent = `Invitation status: ${invitation.status}`;

      const retryButton = document.createElement("button");
      retryButton.type = "button";
      retryButton.textContent = "Retry Invitation Email";

      retryButton.addEventListener("click", async () => {
        retryButton.disabled = true;
        retryButton.textContent = "Retrying email...";

        try {
          const result = await invokeFunction(
            "retry-invitation-email",
            { invitation_id: invitation.id }
          );

          const delivery = result.result || {};

          if (delivery.sent > 0) {
            showMessage(
              nsInvitationMessage,
              "Invitation email sent successfully.",
              "success"
            );

            await loadNsInvitations();
            return;
          }

          if (delivery.failed > 0) {
            throw new Error(
              "Email delivery failed. Please check server delivery logs."
            );
          }

          throw new Error(
            "Email was not sent. The invitation remains unchanged."
          );

        } catch (error) {
          console.error("Invitation email retry failed:", error);

          showMessage(
            nsInvitationMessage,
            error.message || "Email retry failed.",
            "error"
          );

          retryButton.disabled = false;
          retryButton.textContent = "Retry Invitation Email";
        }
      });

      card.append(heading, email, expiry, status, retryButton);
      nsInvitationList.appendChild(card);
    });

  } catch (error) {
    console.error("Loading invitations failed:", error);

    showMessage(
      nsInvitationMessage,
      error.message || "Could not load invitations.",
      "error"
    );
  }
}

// ------------------------------
// STAFF NURSE ONBOARDING
// ------------------------------

  createNsInvitationPanel();
  loadNsInvitations();
  return loadNsInvitations;
}
