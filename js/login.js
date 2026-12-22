
import { login, getProfile, logout } from "./core/auth.js";

const loginForm = document.getElementById("login-form");
const loginButton = document.getElementById("login-button");
const loginMessage = document.getElementById("login-message");
const consentCheckbox = document.getElementById("login-consent");

function showMessage(message, type = "error") {
  loginMessage.textContent = message;
  loginMessage.classList.toggle("success", type === "success");
  loginMessage.classList.toggle("error", type !== "success");
}

function getLoginErrorMessage(error) {
  const message = error?.message || "";

  if (message.includes("Invalid login credentials")) {
    return "Incorrect email or password.";
  }

  if (message.includes("Email not confirmed")) {
    return "Please confirm your email before signing in.";
  }

  if (message.includes("NO_ACTIVE_SESSION")) {
    return "Login session could not be established. Please try again.";
  }

  if (message.includes("PROFILE_NOT_FOUND")) {
    return "Profile not found. Contact your administrator.";
  }

  if (message.includes("ACCOUNT_INACTIVE")) {
    return "Your account is inactive. Contact your administrator.";
  }

  if (message.includes("INVALID_USER_ROLE")) {
    return "Your account role is not authorized.";
  }

  if (message.includes("HOSPITAL_NOT_ASSIGNED")) {
    return "Your account is not assigned to a hospital.";
  }

  if (message.includes("PROFILE_USER_MISMATCH")) {
    return "Account verification failed. Please contact support.";
  }

  if (message.includes("INVALID_AUTH_SESSION")) {
    return "Invalid login session. Please sign in again.";
  }

  return "Login verification failed. Please try again or contact support.";
}

// LOGIN FORM
loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  if (!email || !password) {
    showMessage("Please enter your email and password.");
    return;
  }

  if (!consentCheckbox.checked) {
    showMessage("Please accept the security and privacy policy.");
    return;
  }

  loginButton.disabled = true;
  loginButton.textContent = "Signing in...";
  showMessage("");

  let loginCompleted = false;

  try {
    await login(email, password);

    const profile = await getProfile();

    if (!profile) {
      throw new Error("PROFILE_NOT_FOUND");
    }

    loginCompleted = true;

    showMessage("Login successful. Redirecting...", "success");

    window.location.replace("dashboard.html");

  } catch (error) {
    console.error("Login verification error:", error);

    // Clear session if authentication succeeded
    // but profile verification failed.
    if (!loginCompleted) {
      try {
        await logout();
      } catch (logoutError) {
        console.error("Session cleanup failed:", logoutError);
      }
    }

    showMessage(getLoginErrorMessage(error));

    loginButton.disabled = false;
    loginButton.textContent = "Sign In";
  }
});
