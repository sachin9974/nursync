import { getRoleMenu } from "./role-menu-config.js?v=20261224-accordion-1";

const ICONS = {
  overview: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  hospital: '<path d="M3 21V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v16"/><path d="M9 21v-4h6v4M8 7h2m4 0h2M8 11h2m4 0h2"/>',
  nursing: '<path d="M12 3v6m-3-3h6"/><path d="M5 10a7 7 0 1 0 14 0"/><path d="M3 21c1.5-4 4.5-6 9-6s7.5 2 9 6"/>',
  workforce: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 8v6m-3-3h6"/>',
  administration: '<circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0M19 4l1 1 2-2"/>',
  reports: '<path d="M4 19V5m0 14h17"/><path d="m7 15 4-4 3 2 6-7"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.6-1.4-2.4 1.4-1.1a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.6 1.4 2.4-1.4 1.1a8 8 0 0 1 0 2Z"/>'
};

function categoryFor(label) {
  const value = label.toLowerCase();
  if (value === "dashboard") return "Dashboard";
  if (["hospitals", "hospital overview"].includes(value)) return "Hospital";
  if (["nursing staff", "patients", "ward patients", "my assigned patients", "departments & wards", "wards / units", "nursing handover", "attendance", "duty roster", "leave & other work"].includes(value)) return "Nursing Operations";
  if (["create employee", "reserve employee", "document verification", "nursing profile", "staff profile verification"].includes(value)) return "Workforce";
  if (["user account management", "staff ward assignment", "patient assignment"].includes(value)) return "Administration";
  if (["reports"].includes(value)) return "Reports & Settings";
  if (["settings"].includes(value)) return "Reports & Settings";
  return "Administration";
}

const CATEGORY_ICONS = {
  Dashboard: "overview",
  Hospital: "hospital",
  "Nursing Operations": "nursing",
  Workforce: "workforce",
  Administration: "administration",
  "Reports & Settings": "reports"
};

function makeIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "19");
  svg.setAttribute("height", "19");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
  group.innerHTML = ICONS[name] || ICONS.overview;
  svg.appendChild(group);
  return svg;
}

export function renderRoleSidebar(nav, role) {
  const menuItems = getRoleMenu(role);
  if (!nav || !menuItems) return false;

  const currentPath = window.location.pathname.split("/").pop() || "dashboard.html";
  const currentHash = window.location.hash;
  const groups = new Map();

  menuItems.forEach(item => {
    const category = categoryFor(item[0]);
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(item);
  });

  const fragment = document.createDocumentFragment();
  let firstOpenGroup = null;

  for (const [category, items] of groups) {
    const section = document.createElement("section");
    section.className = "nav-accordion-group";
    const heading = document.createElement("button");
    heading.type = "button";
    heading.className = "nav-accordion-trigger";
    heading.setAttribute("aria-expanded", "false");
    heading.innerHTML = '<span class="nav-accordion-leading"></span><span class="nav-accordion-label"></span><span class="nav-accordion-chevron" aria-hidden="true"></span>';
    heading.querySelector(".nav-accordion-leading").appendChild(makeIcon(CATEGORY_ICONS[category] || "administration"));
    heading.querySelector(".nav-accordion-label").textContent = category;
    const panel = document.createElement("div");
    panel.className = "nav-accordion-panel";
    panel.hidden = true;

    items.forEach(([label, href, options = {}]) => {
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
          firstOpenGroup = section;
        }
      }
      panel.appendChild(link);
    });

    heading.addEventListener("click", () => {
      const willOpen = panel.hidden;
      nav.querySelectorAll(".nav-accordion-panel").forEach(other => {
        other.hidden = true;
        other.previousElementSibling?.setAttribute("aria-expanded", "false");
      });
      if (willOpen) {
        panel.hidden = false;
        heading.setAttribute("aria-expanded", "true");
      }
    });

    section.append(heading, panel);
    fragment.appendChild(section);
    if (category === "Dashboard") {
      panel.hidden = false;
      heading.setAttribute("aria-expanded", "true");
    }
  }

  nav.replaceChildren(fragment);
  if (firstOpenGroup) {
    const panel = firstOpenGroup.querySelector(".nav-accordion-panel");
    const trigger = firstOpenGroup.querySelector(".nav-accordion-trigger");
    if (panel) panel.hidden = false;
    trigger?.setAttribute("aria-expanded", "true");
  }
  return true;
}
