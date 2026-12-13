
import { getSession, getProfile, logout } from "./auth.js";

const adminName = document.getElementById("admin-name");
const adminRole = document.getElementById("admin-role");
const logoutButton = document.getElementById("logout-button");

const roleNames = {
  super_admin: "Super Administrator",
  hospital_admin: "Hospital Administrator",
  hr_manager: "HR Manager",
  nursing_superintendent: "Nursing Superintendent",
  deputy_superintendent: "Deputy Nursing Superintendent",
  nursing_supervisor: "Nursing Supervisor"
};

async function protectDashboard() {
  try {
    const session = await getSession();

    if (!session) {
      window.location.replace("login.html");
      return;
    }

    const profile = await getProfile();

    if (!profile || !roleNames[profile.role]) {
      await logout();
      window.location.replace("login.html");
      return;
    }

    adminName.textContent = profile.full_name || "User";
    adminRole.textContent = roleNames[profile.role];

  } catch (error) {
    console.error("Dashboard authorization error:", error);
    window.location.replace("login.html");
  }
}

logoutButton.addEventListener("click", async () => {
  logoutButton.disabled = true;
  logoutButton.textContent = "Signing out...";

  try {
    await logout();
    window.location.replace("login.html");
  } catch (error) {
    console.error("Logout error:", error);
    logoutButton.disabled = false;
    logoutButton.textContent = "Sign Out";
  }
});

protectDashboard();
