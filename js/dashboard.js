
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
      alert("ERROR: No active session found.");
      return;
    }

    const profile = await getProfile();

    if (!profile) {
      alert("ERROR: Profile not found.");
      return;
    }

    if (!roleNames[profile.role]) {
      alert("ERROR: Unauthorized role: " + profile.role);
      return;
    }

    adminName.textContent = profile.full_name || "User";
    adminRole.textContent = roleNames[profile.role];

    console.log("Dashboard access verified:", profile);

  } catch (error) {
    console.error("Dashboard verification error:", error);
    alert("Dashboard Error: " + error.message);
  }
}

logoutButton.addEventListener("click", async () => {
  try {
    await logout();
    window.location.replace("login.html");
  } catch (error) {
    alert("Logout Error: " + error.message);
  }
});

protectDashboard();
