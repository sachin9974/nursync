
import { supabase } from "./core/supabase.js";

const form = document.getElementById("invitation-form");
const button = document.getElementById("submit-button");
const message = document.getElementById("message");

const params = new URLSearchParams(window.location.search);
const invitationToken = params.get("token");

function showMessage(text, type = "error") {
  message.textContent = text;
  message.classList.toggle("success", type === "success");
  message.classList.toggle("error", type !== "success");
}

async function acceptInvitation() {
  const { data, error } = await supabase.functions.invoke(
    "accept-user-invitation",
    {
      body: { token: invitationToken }
    }
  );

  if (error) {
    throw new Error(error.message || "Invitation acceptance failed.");
  }

  if (!data?.success) {
    throw new Error(data?.error || "Invitation acceptance failed.");
  }

  showMessage(
    "Invitation accepted successfully! Redirecting to login...",
    "success"
  );

  setTimeout(() => {
    window.location.replace("login.html");
  }, 2000);
}

async function checkConfirmedSession() {
  if (!invitationToken) {
    showMessage("Invitation token is missing or invalid.");
    form.hidden = true;
    return;
  }

  try {
    const {
      data: { session },
      error
    } = await supabase.auth.getSession();

    if (error) throw error;

    if (session) {
      button.disabled = true;
      button.textContent = "Activating Account...";

      await acceptInvitation();
    }
  } catch (error) {
    console.error("Invitation session error:", error);
    showMessage(error.message || "Unable to verify your session.");
    button.disabled = false;
    button.textContent = "Create Account";
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  const confirmPassword =
    document.getElementById("confirm-password").value;

  if (!invitationToken) {
    showMessage("Invitation token is missing.");
    return;
  }

  if (password.length < 8) {
    showMessage("Password must contain at least 8 characters.");
    return;
  }

  if (password !== confirmPassword) {
    showMessage("Passwords do not match.");
    return;
  }

  button.disabled = true;
  button.textContent = "Creating Account...";
  showMessage("");

  try {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo:
          `${window.location.origin}${window.location.pathname}` +
          `?token=${encodeURIComponent(invitationToken)}`
      }
    });

    if (error) throw error;

    if (data.session) {
      button.textContent = "Activating Account...";
      await acceptInvitation();
    } else {
      showMessage(
        "Registration started. Please check your email and confirm your email address to activate your invitation.",
        "success"
      );

      button.disabled = true;
      button.textContent = "Check Your Email";
    }
  } catch (error) {
    console.error("Invitation registration error:", error);
    showMessage(error.message || "Unable to create account.");
    button.disabled = false;
    button.textContent = "Create Account";
  }
});

checkConfirmedSession();
