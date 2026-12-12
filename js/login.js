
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
      throw new Error("No authorized user profile found.");
    }

    showMessage("Login successful. Redirecting...", "success");

    window.location.replace("dashboard.html");

  } catch (error) {
    await logout().catch(() => {});

    console.error("Login error:", error);
    showMessage("Login failed. Check your credentials or account access.");

    loginButton.disabled = false;
    loginButton.textContent = "Sign In";
  }
});
