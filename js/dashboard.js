
import { supabase } from "./supabase.js";
import { getSession, getProfile, logout } from "./auth.js";

const adminName = document.getElementById("admin-name");
const adminRole = document.getElementById("admin-role");
const logoutButton = document.getElementById("logout-button");

async function protectDashboard() {
  try {
    const session = await getSession();

    if (!session) {
      window.location.replace("login.html");
      return;
    }

    const profile = await getProfile();

    if (!profile) {
      await logout();
      window.location.replace("login.html");
      return;
    }

    if (profile.role !== "super_admin") {
      await logout();
      window.location.replace("login.html");
      return;
    }

    adminName.textContent = profile.full_name || "Super Admin";
    adminRole.textContent = "Super Administrator";

  } catch (error) {
    console.error("Dashboard authorization error:", error);

    await logout().catch(() => {});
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
