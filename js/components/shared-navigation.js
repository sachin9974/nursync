import { logout } from "../core/auth.js";

const READY_ATTRIBUTE = "data-nursync-shared-navigation";

export function setupSharedNavigation() {
  if (document.documentElement.hasAttribute(READY_ATTRIBUTE)) return;
  document.documentElement.setAttribute(READY_ATTRIBUTE, "true");

  document.addEventListener("click", async event => {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    if (!target) return;

    const signOutButton = target.closest("#logout-button");
    if (signOutButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (signOutButton.disabled) return;

      const originalLabel = signOutButton.textContent;
      signOutButton.disabled = true;
      signOutButton.textContent = "Signing out...";
      try {
        await logout();
        window.location.replace("login.html");
      } catch (error) {
        console.error("NurSync sign out failed:", error);
        signOutButton.disabled = false;
        signOutButton.textContent = originalLabel?.trim() || "Sign Out";
        window.alert("Unable to sign out. Please try again.");
      }
      return;
    }

    const menuButton = target.closest(".sidebar-toggle");
    if (menuButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const sidebar = menuButton.closest(".sidebar") || document.querySelector(".sidebar");
      if (!sidebar) return;
      const isOpen = sidebar.classList.toggle("mobile-open");
      menuButton.setAttribute("aria-expanded", String(isOpen));
      menuButton.textContent = isOpen ? "✕ Close Menu" : "☰ Menu";
      return;
    }

    const navLink = target.closest(".sidebar-nav a");
    if (navLink && window.matchMedia("(max-width: 650px)").matches) {
      const sidebar = navLink.closest(".sidebar");
      const toggle = sidebar?.querySelector(".sidebar-toggle");
      sidebar?.classList.remove("mobile-open");
      toggle?.setAttribute("aria-expanded", "false");
      if (toggle) toggle.textContent = "☰ Menu";
    }
  }, true);

  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    const sidebar = document.querySelector(".sidebar.mobile-open");
    if (!sidebar) return;
    sidebar.classList.remove("mobile-open");
    const toggle = sidebar.querySelector(".sidebar-toggle");
    toggle?.setAttribute("aria-expanded", "false");
    if (toggle) toggle.textContent = "☰ Menu";
  });
}
