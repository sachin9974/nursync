import { getSession, getProfile, logout } from "./core/auth.js";

async function initializeApp() {
  try {
    const session = await getSession();

    if (!session) {
      window.location.replace("login.html");
      return;
    }

    // Reuse the verified session instead of requesting it again inside getProfile.
    const profile = await getProfile(session);

    const allowedRoles = [
      "super_admin",
      "hospital_admin",
      "hr_manager",
      "nursing_superintendent",
      "deputy_superintendent",
      "nursing_supervisor"
    ];

    if (!profile || !allowedRoles.includes(profile.role)) {
      await logout();
      window.location.replace("login.html");
      return;
    }

    window.location.replace("dashboard.html");

  } catch (error) {
    console.error("Application initialization failed:", error);
    window.location.replace("login.html");
  }
}

initializeApp();
