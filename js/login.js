
import { login, getProfile, logout } from "./auth.js";

const loginForm = document.getElementById("login-form");
const loginButton = document.getElementById("login-button");
const loginMessage = document.getElementById("login-message");
const consentCheckbox = document.getElementById("login-consent");

function showMessage(message, type = "error") {
  loginMessage.textContent = message;
  loginMessage.style.color =
    type === "success" ? "#16803c" : "#c0392b";
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  if (!consentCheckbox.checked) {
    showMessage("Please accept the security and privacy policy.");
    return;
  }

  loginButton.disabled = true;
  loginButton.textContent = "Signing in...";
  showMessage("");

  try {
    await login(email, password);

    const profile = await getProfile();

    if (!profile) {
      throw new Error("PROFILE_NOT_FOUND");
    }

    if (!profile.is_active) {
      throw new Error("ACCOUNT_INACTIVE");
    }

    showMessage("Login successful. Redirecting...", "success");

    window.location.replace("dashboard.html");

  } catch (error) {
    console.error("Login error:", error);

    await logout().catch(() => {});

    const errorMessage = error?.message || "Unknown error";

    if (errorMessage.includes("Invalid login credentials")) {
      showMessage("Incorrect email or password.");
    } else if (errorMessage.includes("Failed to fetch")) {
      showMessage("Network error. Check Supabase connection.");
    } else if (errorMessage.includes("PROFILE_NOT_FOUND")) {
      showMessage("Login succeeded, but user profile was not found.");
    } else if (errorMessage.includes("ACCOUNT_INACTIVE")) {
      showMessage("Your account is inactive.");
    } else {
      showMessage("Login error: " + errorMessage);
    }

    loginButton.disabled = false;
    loginButton.textContent = "Sign In";
  }
});
