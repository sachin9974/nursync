// Shared welcome banner for authenticated NurSync workspaces.
// Uses the page existing authenticated display name; it does not make API calls.
function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function initializePageWelcome() {
  const main = document.querySelector("main.dashboard-main, main.main-content");
  const header = main?.querySelector(":scope > .dashboard-header, :scope > .page-header");
  if (!main || !header) return;

  const pageTitle = header.querySelector("h1")?.textContent?.trim() || "NurSync";
  let banner = main.querySelector(":scope > .page-welcome");
  if (!banner && pageTitle.toLowerCase() === "dashboard") banner = main.querySelector(":scope > .welcome-section");

  if (!banner) {
    banner = document.createElement("section");
    banner.className = "welcome-section page-welcome";
    banner.setAttribute("aria-label", "Welcome");
    const heading = document.createElement("h2");
    const description = document.createElement("p");
    banner.append(heading, description);
    header.insertAdjacentElement("afterend", banner);
  }

  const heading = banner.querySelector("h2") || document.createElement("h2");
  const description = banner.querySelector("p") || document.createElement("p");
  if (!heading.isConnected) banner.appendChild(heading);
  if (!description.isConnected) banner.appendChild(description);

  const update = () => {
    const rawName = document.getElementById("admin-name")?.textContent?.trim() || "";
    const name = rawName && !/^(loading|verifying|—|-)/i.test(rawName) ? rawName : "";
    heading.textContent = name ? getGreeting() + ", " + name : "Welcome to NurSync";
    description.textContent = pageTitle.toLowerCase() === "dashboard"
      ? "Your hospital nursing management workspace. Manage nursing operations from one place."
      : "Welcome to your " + pageTitle + " workspace. Your nursing operations are all in one place.";
  };

  update();
  const nameNode = document.getElementById("admin-name");
  if (nameNode && !nameNode.dataset.welcomeObserverAttached) {
    nameNode.dataset.welcomeObserverAttached = "true";
    new MutationObserver(update).observe(nameNode, { childList: true, characterData: true, subtree: true });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializePageWelcome, { once: true });
} else {
  initializePageWelcome();
}
