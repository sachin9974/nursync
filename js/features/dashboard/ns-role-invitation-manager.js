// Nursing Superintendent: direct invitations for Deputy Superintendent and Ward Incharge.
// The edge function remains the authority for role and hospital validation.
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
    !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(normalizedEmail)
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
  const message = result.email_delivery_message ||
    (delivery === "sent"
      ? roleLabel + " invitation email sent."
      : roleLabel + " invitation created; email delivery is pending.");

  return {
    message,
    type: delivery === "failed" ? "error" : delivery === "sent" ? "success" : "info"
  };
}

export function initializeNsRoleInvitationManager({
  profile,
  accountSection,
  invokeFunction,
  showMessage
}) {
  if (
    profile?.role !== "nursing_superintendent" ||
    !profile.hospital_id ||
    !accountSection ||
    typeof invokeFunction !== "function"
  ) return;

  const panel = document.createElement("section");
  panel.className = "account-form ns-role-invitation-panel";

  const heading = document.createElement("h3");
  heading.textContent = "Deputy Superintendent & Ward Incharge Invitations";

  const description = document.createElement("p");
  description.textContent =
    "Nursing Superintendent can directly invite Deputy Superintendents and Ward Incharges for this hospital.";

  const message = document.createElement("p");
  message.className = "form-message";
  message.setAttribute("role", "status");
  message.setAttribute("aria-live", "polite");

  panel.append(heading, description, message);

  const forms = [
    { role: "deputy_superintendent", label: "Deputy Superintendent" },
    { role: "ward_incharge", label: "Ward Incharge" }
  ];

  forms.forEach(({ role, label }) => {
    const form = document.createElement("form");
    form.className = "ns-role-invitation-form";

    const subheading = document.createElement("h4");
    subheading.textContent = "Invite " + label;

    const nameLabel = document.createElement("label");
    nameLabel.textContent = "Full Name";
    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.name = "full_name";
    nameInput.maxLength = 120;
    nameInput.autocomplete = "name";
    nameInput.required = true;

    const emailLabel = document.createElement("label");
    emailLabel.textContent = "Email Address";
    const emailInput = document.createElement("input");
    emailInput.type = "email";
    emailInput.name = "email";
    emailInput.maxLength = 254;
    emailInput.autocomplete = "email";
    emailInput.required = true;

    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = "Send " + label + " Invitation";

    form.append(subheading, nameLabel, nameInput, emailLabel, emailInput, submit);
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
}
