// Super Admin: list and manage Hospital Admin accounts for the assigned hospital.
// Existing edge-function operations and confirmation behavior are retained.
export function initializeHospitalAdminAccounts({ profile, invokeFunction, showMessage }) {
  if (profile?.role !== "super_admin" || !profile.hospital_id) return;

async function loadHospitalAdminAccounts() {
  if (profile?.role !== "super_admin") return;
  const list = document.getElementById("hospital-admin-accounts-list");
  const message = document.getElementById("hospital-admin-accounts-message");
  if (!list || !message) return;
  list.textContent = "Loading Hospital Admin accounts...";
  try {
    const result = await invokeFunction("super-admin-manage-hospital-admin", { action: "list" });
    list.replaceChildren();
    const accounts = result.accounts || [];
    if (!accounts.length) {
      list.textContent = "No Hospital Admin accounts found for this assigned hospital.";
    } else {
      accounts.forEach(account => {
        const card = document.createElement("article");
        card.className = "account-form";
        const heading = document.createElement("h4");
        heading.textContent = account.full_name || "Hospital Admin";
        const details = document.createElement("p");
        details.textContent = account.email + " · " + (account.is_active ? "Active" : "Inactive");
        card.append(heading, details);
        if (account.is_active) {
          const emailForm = document.createElement("form");
          emailForm.className = "account-form";
          const emailLabel = document.createElement("label");
          emailLabel.textContent = "Update email";
          const emailInput = document.createElement("input");
          emailInput.type = "email"; emailInput.required = true; emailInput.maxLength = 254;
          emailInput.value = account.email || "";
          const emailButton = document.createElement("button");
          emailButton.type = "submit"; emailButton.textContent = "Update Email";
          emailForm.append(emailLabel, emailInput, emailButton);
          emailForm.addEventListener("submit", async event => {
            event.preventDefault();
            emailButton.disabled = true;
            try {
              await invokeFunction("super-admin-manage-hospital-admin", { action: "set_email", target_user_id: account.id, email: emailInput.value.trim() });
              showMessage(message, "Hospital Admin email updated.", "success");
              await loadHospitalAdminAccounts();
            } catch (error) { showMessage(message, error.message, "error"); }
            finally { emailButton.disabled = false; }
          });
          const passwordForm = document.createElement("form");
          passwordForm.className = "account-form";
          const passwordLabel = document.createElement("label");
          passwordLabel.textContent = "Set new password";
          const passwordInput = document.createElement("input");
          passwordInput.type = "password"; passwordInput.minLength = 10; passwordInput.maxLength = 128; passwordInput.required = true; passwordInput.autocomplete = "new-password";
          const passwordButton = document.createElement("button");
          passwordButton.type = "submit"; passwordButton.textContent = "Reset Password";
          passwordForm.append(passwordLabel, passwordInput, passwordButton);
          passwordForm.addEventListener("submit", async event => {
            event.preventDefault();
            if (!window.confirm("Reset this Hospital Admin's password?")) return;
            passwordButton.disabled = true;
            try {
              await invokeFunction("super-admin-manage-hospital-admin", { action: "reset_password", target_user_id: account.id, new_password: passwordInput.value });
              passwordForm.reset();
              showMessage(message, "Hospital Admin password reset successfully.", "success");
            } catch (error) { showMessage(message, error.message, "error"); }
            finally { passwordButton.disabled = false; }
          });
          const deactivateButton = document.createElement("button");
          deactivateButton.type = "button"; deactivateButton.className = "danger-button"; deactivateButton.textContent = "Deactivate Account";
          deactivateButton.addEventListener("click", async () => {
            if (!window.confirm("Deactivate this Hospital Admin account? The account will no longer be able to sign in.")) return;
            deactivateButton.disabled = true;
            try {
              await invokeFunction("super-admin-manage-hospital-admin", { action: "deactivate", target_user_id: account.id });
              showMessage(message, "Hospital Admin account deactivated.", "success");
              await loadHospitalAdminAccounts();
            } catch (error) { showMessage(message, error.message, "error"); deactivateButton.disabled = false; }
          });
          card.append(emailForm, passwordForm, deactivateButton);
        }
        list.appendChild(card);
      });
    }
    message.textContent = "Only Hospital Admin accounts belonging to your assigned hospital are shown.";
    message.className = "form-message info";
  } catch (error) {
    list.textContent = "Unable to load Hospital Admin accounts.";
    showMessage(message, error.message, "error");
  }
}

  loadHospitalAdminAccounts();
}
