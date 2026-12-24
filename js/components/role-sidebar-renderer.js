import { getRoleMenu } from "./role-menu-config.js?v=20261224-ward-incharge-attendance-2";

export function renderRoleSidebar(nav, role) {
  const menuItems = getRoleMenu(role);
  if (!nav || !menuItems) return false;

  const currentPath = window.location.pathname.split("/").pop() || "dashboard.html";
  const currentHash = window.location.hash;
  const fragment = document.createDocumentFragment();

  for (const [label, href, options = {}] of menuItems) {
    const link = document.createElement("a");
    link.textContent = label;
    link.href = href;

    if (options.id) link.id = options.id;

    if (options.disabled) {
      link.classList.add("is-disabled");
      link.setAttribute("aria-disabled", "true");
      link.tabIndex = -1;
      link.addEventListener("click", event => event.preventDefault());
    } else {
      const [targetPath, targetHash = ""] = href.split("#");
      const isActive = targetPath === currentPath &&
        (targetHash ? currentHash === "#" + targetHash : !currentHash);

      if (isActive) {
        link.classList.add("active");
        link.setAttribute("aria-current", "page");
      }
    }

    fragment.appendChild(link);
  }

  nav.replaceChildren(fragment);
  return true;
}
