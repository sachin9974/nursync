// Role-gated account creation, invitation and supervisor request form actions.
// Existing form validation, edge-function names, payloads and status messages are preserved.
export function initializeAccountFormActions({ profile, hospitalAdminForm, superintendentForm, supervisorRequestForm, accountMessage, invokeFunction, showMessage, setFormLoading, refreshNsInvitations, refreshNsSupervisorRequests }) {
  if (!profile?.role) return;

// SUPER ADMIN: INVITE HOSPITAL ADMIN THROUGH THE VERIFIED INVITATION FLOW
hospitalAdminForm?.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (profile?.role !== "super_admin") return;

  showMessage(accountMessage, "");
  setFormLoading(hospitalAdminForm, true, "Sending invitation...");

  try {
    const fullName = document.getElementById("ha-full-name").value.trim();
    const email = document.getElementById("ha-email").value.trim();
    const verificationReference = document.getElementById("ha-verification-reference").value.trim();

    const result = await invokeFunction("provision-hospital-role", {
      full_name: fullName,
      email,
      target_role: "hospital_admin",
      verification_reference: verificationReference
    });

    const deliveryStatus = result.email_delivery_status;
    showMessage(
      accountMessage,
      result.message || (deliveryStatus === "sent"
        ? "Hospital Admin invitation sent."
        : "Hospital Admin invitation created; email delivery is pending."),
      deliveryStatus === "failed" ? "error" : deliveryStatus === "sent" ? "success" : "info"
    );

    hospitalAdminForm.reset();

  } catch (error) {
    console.error("Hospital Admin invitation error:", error);
    showMessage(accountMessage, error.message, "error");
  } finally {
    setFormLoading(hospitalAdminForm, false);
  }
});

// SUPER ADMIN: LIST AND MANAGE HOSPITAL ADMIN ACCOUNTS (ASSIGNED HOSPITAL ONLY)
// HOSPITAL ADMIN: INVITE NURSING SUPERINTENDENT
superintendentForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (profile?.role !== "hospital_admin") return;

  showMessage(accountMessage, "");
  setFormLoading(superintendentForm, true, "Sending invitation...");

  try {
    const fullName = document.getElementById("ns-full-name").value.trim();
    const email = document.getElementById("ns-email").value.trim();

    const result = await invokeFunction("provision-hospital-role", {
      full_name: fullName,
      email,
      target_role: "nursing_superintendent",
      verification_reference: ""
    });

    showMessage(
      accountMessage,
      result.message || "Nursing Superintendent invitation process completed.",
      "success"
    );

    superintendentForm.reset();
    await refreshNsInvitations?.();

  } catch (error) {
    console.error("Nursing Superintendent invitation error:", error);
    showMessage(accountMessage, error.message, "error");
  } finally {
    setFormLoading(superintendentForm, false);
  }
});

// NURSING SUPERINTENDENT: REQUEST SUPERVISOR ACCOUNT
supervisorRequestForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (profile?.role !== "nursing_superintendent") return;

  showMessage(accountMessage, "");
  setFormLoading(supervisorRequestForm, true, "Submitting request...");

  try {
    const body = {
      full_name: document.getElementById("sr-full-name").value.trim(),
      email: document.getElementById("sr-email").value.trim(),
      mobile: document.getElementById("sr-mobile").value.trim(),
      department_id: document.getElementById("sr-department").value.trim(),
      request_reason: document.getElementById("sr-reason").value.trim()
    };

    const result = await invokeFunction("ns-request-supervisor", body);

    showMessage(
      accountMessage,
      result.message || "Supervisor account request submitted successfully.",
      "success"
    );

    supervisorRequestForm.reset();
    await refreshNsSupervisorRequests?.();

  } catch (error) {
    console.error("Supervisor request error:", error);
    showMessage(accountMessage, error.message, "error");
  } finally {
    setFormLoading(supervisorRequestForm, false);
  }
});

// HOSPITAL ADMIN: LOAD PENDING SUPERVISOR REQUESTS
}
