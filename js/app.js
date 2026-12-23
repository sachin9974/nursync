import { getSession } from "./core/auth.js";

async function initializeApp() {
  try {
    // The dashboard performs the authoritative profile, active-account,
    // and role checks. Avoid repeating that database lookup on the entry page.
    const session = await getSession();

    if (!session) {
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
