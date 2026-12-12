
import { getSession, getProfile, logout } from "./auth.js";

async function initializeApp() {
  try {
    const session = await getSession();

    if (!session) {
      window.location.replace("login.html");
      return;
    }

    const profile = await getProfile();

    if (!profile || profile.role !== "super_admin") {
      await logout();
      window.location.replace("login.html");
      return;
    }

    window.location.replace("dashboard.html");

  } catch (error) {
    console.error("Application initialization failed:", error);
    await logout().catch(() => {});
    window.location.replace("login.html");
  }
}

initializeApp();
