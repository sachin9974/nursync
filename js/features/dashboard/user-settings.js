const ROLE_LABELS = {
  super_admin: "Super Administrator", hospital_admin: "Hospital Administrator",
  hr_manager: "HR Manager", nursing_superintendent: "Nursing Superintendent",
  deputy_superintendent: "Deputy Nursing Superintendent",
  assistant_nursing_superintendent: "Assistant Nursing Superintendent",
  ward_incharge: "Ward Incharge", staff_nurse: "Staff Nurse"
};
function setMessage(node, message, type = "info") {
  if (!node) return;
  node.textContent = message;
  node.className = "form-message " + type;
}
export async function initializeUserSettings({ supabase, profile, roleNames = ROLE_LABELS }) {
  const setText = (id, value) => {
    const node = document.getElementById(id);
    if (node) node.textContent = value || "Not available";
  };
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    const user = data?.user;
    setText("settings-profile-name", profile?.full_name);
    setText("settings-profile-role", roleNames[profile?.role] || profile?.role);
    setText("settings-profile-email", user?.email);
    setText("settings-profile-hospital", profile?.hospital_name || profile?.hospital_id);
    setText("settings-profile-department", profile?.department_name || profile?.department);
    setText("settings-profile-status", user?.email_confirmed_at ? "Email verified" : "Email verification pending");
    const emailInput = document.getElementById("settings-new-email");
    if (emailInput && user?.email) emailInput.placeholder = user.email;
  } catch (error) {
    console.error("Settings profile load failed:", error);
    setText("settings-profile-name", profile?.full_name);
    setText("settings-profile-role", roleNames[profile?.role] || profile?.role);
    setMessage(document.getElementById("settings-email-message"), "Profile details could not be fully loaded. Refresh and try again.", "error");
  }
  const emailForm = document.getElementById("settings-email-form");
  emailForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const input = document.getElementById("settings-new-email");
    const message = document.getElementById("settings-email-message");
    const button = emailForm.querySelector('button[type="submit"]');
    const email = input?.value.trim();
    if (!email) return;
    button.disabled = true;
    setMessage(message, "Sending email change request...", "info");
    try {
      const { error } = await supabase.auth.updateUser({ email });
      if (error) throw error;
      setMessage(message, "Confirmation link sent. Open the link in your new email address to complete the change.", "success");
      emailForm.reset();
    } catch (error) {
      setMessage(message, error.message || "Unable to request email change.", "error");
    } finally { button.disabled = false; }
  });
  const passwordForm = document.getElementById("settings-password-form");
  passwordForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const password = document.getElementById("settings-new-password")?.value || "";
    const confirmation = document.getElementById("settings-confirm-password")?.value || "";
    const message = document.getElementById("settings-password-message");
    const button = passwordForm.querySelector('button[type="submit"]');
    if (password.length < 8) { setMessage(message, "Password must contain at least 8 characters.", "error"); return; }
    if (password !== confirmation) { setMessage(message, "New password and confirmation do not match.", "error"); return; }
    button.disabled = true;
    setMessage(message, "Updating password...", "info");
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setMessage(message, "Password updated successfully.", "success");
      passwordForm.reset();
    } catch (error) {
      setMessage(message, error.message || "Unable to update password.", "error");
    } finally { button.disabled = false; }
  });
}
