import { getNsCreatedRoleInvitations } from "../../application/use-cases/nursing-role-invitation-workflows.js";
// NS invitation management: safe status visibility and controlled retry.
export const NS_INVITABLE_ROLES = Object.freeze([
  "deputy_superintendent",
  "ward_incharge"
]);

export function buildNsRoleInvitationPayload({ fullName, email, targetRole }) {
  const normalizedName = String(fullName ?? "").trim();
  const normalizedEmail = String(email ?? "").trim().toLowerCase();
  const role = String(targetRole ?? "").trim();

  if (normalizedName.length < 2 || normalizedName.length > 120) {
    throw new Error("Enter a valid full name (2–120 characters).");
  }
  if (
    normalizedEmail.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
  ) {
    throw new Error("Enter a valid email address.");
  }
  if (!NS_INVITABLE_ROLES.includes(role)) {
    throw new Error("Only Deputy Superintendent and Ward Incharge can be invited here.");
  }

  return {
    full_name: normalizedName,
    email: normalizedEmail,
    target_role: role
  };
}

export function getNsInvitationFeedback(result, roleLabel) {
  if (!result?.success || !result?.invitation_created) {
    throw new Error("Invitation could not be created. Please try again.");
  }
  const delivery = result.email_delivery_status;
  return {
    message: result.email_delivery_message ||
      (delivery === "sent"
        ? roleLabel + " invitation email sent."
        : roleLabel + " invitation created; email delivery is pending."),
    type: delivery === "failed" ? "error" : delivery === "sent" ? "success" : "info"
  };
}

export function formatNsInvitationStatus(row, now = Date.now()) {
  const expired = row?.expires_at && new Date(row.expires_at).getTime() <= now;
  const status = expired && row?.invitation_status === "invited"
    ? "expired"
    : String(row?.invitation_status || "unknown").toLowerCase();
  const email = String(row?.email_status || "not_queued").toLowerCase();
  const invitationLabel = ({
    invited: "Invitation pending",
    accepted: "Accepted",
    expired: "Expired",
    revoked: "Revoked"
  })[status] || status;

  const emailLabel = ({
    sent: "Email sent",
    failed: "Email failed",
    pending: "Email queued",
    processing: "Email sending",
    not_queued: "Email not queued"
  })[email] || email;

  return { invitationLabel, emailLabel };
}

export function canRetryNsInvitation(row, now = Date.now()) {
  const expiresAt = row?.expires_at ? new Date(row.expires_at).getTime() : 0;
  return row?.invitation_status === "invited" &&
    expiresAt > now &&
    row?.email_status === "failed" &&
    Number(row?.email_attempts || 0) < 5 &&
    Boolean(row?.invitation_id);
}

function appendText(parent, tag, value, className) {
  const element = document.createElement(tag);
  element.textContent = value;
  if (className) element.className = className;
  parent.appendChild(element);
  return element;
}

export function initializeNsRoleInvitationManager({
  supabase,
  profile,
  accountSection,
  invokeFunction,
  showMessage
}) {
  if (
    profile?.role !== "nursing_superintendent" ||
    !profile.hospital_id ||
    !accountSection ||
    typeof invokeFunction !== "function" ||
    !supabase
  ) return;

  const panel = document.createElement("section");
  panel.className = "account-form ns-role-invitation-panel";
  appendText(panel, "h3", "Deputy Superintendent & Ward Incharge Invitations");
  appendText(
    panel,
    "p",
    "Nursing Superintendent can directly invite Deputy Superintendents and Ward Incharges for this hospital."
  );

  const message = appendText(panel, "p", "", "form-message");
  message.setAttribute("role", "status");
  message.setAttribute("aria-live", "polite");

  const forms = [
    { role: "deputy_superintendent", label: "Deputy Superintendent" },
    { role: "ward_incharge", label: "Ward Incharge" }
  ];

  async function loadInvitations() {
    list.replaceChildren();
    appendText(list, "p", "Loading invitations...");
    refresh.disabled = true;
    try {
      const data = await getNsCreatedRoleInvitations({ supabase, profile });
      list.replaceChildren();
      if (!data?.length) {
        appendText(list, "p", "No Deputy Superintendent or Ward Incharge invitations created yet.");
        return;
      }
      data.forEach(row => {
        const item = document.createElement("article");
        item.className = "ns-invitation-row";
        const roleLabel = row.invited_role === "deputy_superintendent"
          ? "Deputy Superintendent" : "Ward Incharge";
        appendText(item, "h4", row.full_name + " — " + roleLabel);
        appendText(item, "p", row.email);
        const status = formatNsInvitationStatus(row);
        appendText(item, "p", status.invitationLabel + " · " + status.emailLabel);
        appendText(item, "p", "Created: " + new Date(row.created_at).toLocaleString());
        appendText(item, "p", "Email attempts: " + Number(row.email_attempts || 0));
        if (row.expires_at) {
          appendText(item, "p", "Expires: " + new Date(row.expires_at).toLocaleString());
        }
        if (canRetryNsInvitation(row)) {
          const retry = document.createElement("button");
          retry.type = "button";
          retry.textContent = "Retry Email";
          retry.addEventListener("click", async () => {
            retry.disabled = true;
            retry.textContent = "Retrying...";
            try {
              const result = await invokeFunction("ns-retry-invitation-email", {
                invitation_id: row.invitation_id
              });
              if (!result?.success) throw new Error(result?.error || "Email retry failed.");
              showMessage(message, result.email_sent
                ? "Invitation email sent successfully."
                : "Retry started, but email delivery is not confirmed.", result.email_sent ? "success" : "info");
              await loadInvitations();
            } catch (error) {
              showMessage(message, error.message || "Could not retry invitation email.", "error");
              retry.disabled = false;
              retry.textContent = "Retry Email";
            }
          });
          item.appendChild(retry);
        }
        list.appendChild(item);
      });
    } catch (error) {
      console.error("NS invitation list failed:", error);
      list.replaceChildren();
      appendText(list, "p", "Could not load invitation history. Please refresh and try again.");
      showMessage(message, "Invitation history could not be loaded.", "error");
    } finally {
      refresh.disabled = false;
    }
  }

  const refresh = document.createElement("button");
  refresh.type = "button";
  refresh.className = "secondary-button";
  refresh.textContent = "Refresh Invitations";
  refresh.addEventListener("click", loadInvitations);
  panel.appendChild(refresh);

  const listHeading = appendText(panel, "h4", "Your Invitations");
  const list = document.createElement("div");
  list.className = "ns-invitation-list";
  panel.appendChild(listHeading);
  panel.appendChild(list);

  forms.forEach(({ role, label }) => {
    const form = document.createElement("form");
    form.className = "ns-role-invitation-form";
    appendText(form, "h4", "Invite " + label);

    const nameLabel = appendText(form, "label", "Full Name");
    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.name = "full_name";
    nameInput.maxLength = 120;
    nameInput.autocomplete = "name";
    nameInput.required = true;
    nameLabel.appendChild(nameInput);

    const emailLabel = appendText(form, "label", "Email Address");
    const emailInput = document.createElement("input");
    emailInput.type = "email";
    emailInput.name = "email";
    emailInput.maxLength = 254;
    emailInput.autocomplete = "email";
    emailInput.required = true;
    emailLabel.appendChild(emailInput);

    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = "Send " + label + " Invitation";
    form.appendChild(submit);

    form.addEventListener("submit", async event => {
      event.preventDefault();
      let payload;
      try {
        payload = buildNsRoleInvitationPayload({
          fullName: nameInput.value,
          email: emailInput.value,
          targetRole: role
        });
      } catch (error) {
        showMessage(message, error.message, "error");
        return;
      }
      submit.disabled = true;
      submit.textContent = "Creating invitation...";
      showMessage(message, "Creating " + label + " invitation...", "info");
      try {
        const result = await invokeFunction("ns-provision-nursing-role", payload);
        const feedback = getNsInvitationFeedback(result, label);
        showMessage(message, feedback.message, feedback.type);
        form.reset();
        await loadInvitations();
      } catch (error) {
        console.error(label + " invitation failed:", error);
        showMessage(message, error.message || "Unable to create invitation.", "error");
      } finally {
        submit.disabled = false;
        submit.textContent = "Send " + label + " Invitation";
      }
    });
    panel.appendChild(form);
  });

  const assignmentPanel = accountSection.querySelector(".incharge-ward-options")?.closest(".account-form");
  if (assignmentPanel) accountSection.insertBefore(panel, assignmentPanel);
  else accountSection.appendChild(panel);

  loadInvitations();
}
