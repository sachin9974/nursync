// Role-specific dashboard navigation and responsive sidebar behavior.
export function hideStaffNurseDashboardCards() {
  const main = document.querySelector(".dashboard-main");
  if (!main) return;

  main.querySelector('section.dashboard-cards[aria-label="Dashboard summary"]')?.setAttribute("hidden", "");
  main.querySelector("#ns-overview-cards")?.setAttribute("hidden", "");
  main.querySelector("#roster")?.setAttribute("hidden", "");
  main.querySelector("#reports")?.setAttribute("hidden", "");
  main.querySelector("#settings")?.setAttribute("hidden", "");
  main.querySelector(".page-footer")?.setAttribute("hidden", "");

  const welcome = main.querySelector(".welcome-section");
  if (welcome && !welcome.querySelector("#staff-dashboard-guidance")) {
    const guidance = document.createElement("p");
    guidance.id = "staff-dashboard-guidance";
    guidance.textContent = "Please select a section from the sidebar to continue.";
    welcome.appendChild(guidance);
  }

  const operationsSection = Array.from(main.querySelectorAll(".dashboard-content"))
    .find(section => section.querySelector("h2")?.textContent.trim() === "Nursing Operations");
  operationsSection?.setAttribute("hidden", "");
}

export function setupStaffProfileNavigation({ staffOnboardingPanel, staffProfileNav, dashboardNav }) {
  const main = document.querySelector(".dashboard-main");
  if (!main || !staffOnboardingPanel || !staffProfileNav || !dashboardNav) return;

  const header = main.querySelector(".dashboard-header");
  const otherSections = Array.from(main.children).filter(
    element => element !== header && element !== staffOnboardingPanel
  );
  const originalVisibility = new Map(
    otherSections.map(element => [element, element.hidden])
  );

  function showDashboard() {
    staffOnboardingPanel.hidden = true;
    otherSections.forEach(element => {
      element.hidden = originalVisibility.get(element);
    });
    staffProfileNav.classList.remove("active");
    dashboardNav.classList.add("active");
  }

  function showMyProfile() {
    otherSections.forEach(element => {
      element.hidden = true;
    });
    staffOnboardingPanel.hidden = false;
    dashboardNav.classList.remove("active");
    staffProfileNav.classList.add("active");
  }

  staffProfileNav.addEventListener("click", event => {
    event.preventDefault();
    showMyProfile();
  });

  dashboardNav.addEventListener("click", event => {
    event.preventDefault();
    showDashboard();
  });

  if (window.location.hash === "#staff-onboarding") {
    showMyProfile();
  } else {
    showDashboard();
  }
}

export function setupStaffNurseModuleNavigation() {
  const main = document.querySelector(".dashboard-main");
  const workspace = document.getElementById("staff-module-workspace");
  const frame = document.getElementById("staff-module-frame");
  const headerTitle = main?.querySelector(".dashboard-header h1");
  const headerSubtitle = main?.querySelector(".dashboard-header p");
  const nav = document.getElementById("main-sidebar-nav");
  const dashboardLink = nav?.querySelector('a[href="dashboard.html"]');
  if (!main || !workspace || !frame || !nav || !dashboardLink) return;
  const profilePanel = document.getElementById("staff-onboarding");
  const mainSections = Array.from(main.children).filter(
    element => element !== main.querySelector(".dashboard-header") &&
      element !== workspace && element !== profilePanel
  );
  const originalVisibility = new Map(
    mainSections.map(section => [section, section.hidden])
  );

  const modules = {
    "attendance.html": { title: "Attendance", subtitle: "Staff attendance and shift records." },
    "duty_roster.html": { title: "Duty Roster", subtitle: "Your nursing duty schedule." },
    "my-assigned-patients.html": { title: "My Assigned Patients", subtitle: "Patients currently assigned to you by your Ward Incharge." },
    "nursing-handover.html": { title: "Nursing Handover", subtitle: "Patient-wise and ward-wise shift handover." }
  };

  let moduleResizeObserver = null;

  function applyEmbeddedLayout() {
    try {
      const doc = frame.contentDocument;
      if (!doc) return;

      if (!doc.getElementById("nursync-embedded-layout")) {
        const style = doc.createElement("style");
        style.id = "nursync-embedded-layout";
        style.textContent = `
          html, body { min-height: 0 !important; height: auto !important; overflow-y: hidden !important; }
          body { margin: 0 !important; background: transparent !important; }
          body > .dashboard-layout,
          body > .app-container { min-height: 0 !important; height: auto !important; }
          body .sidebar { display: none !important; }
          body .dashboard-header,
          body .page-header { display: none !important; }
          body .dashboard-main,
          body .main-content {
            width: 100% !important; min-height: 0 !important; height: auto !important;
            margin: 0 !important; padding: 0 !important; overflow: visible !important;
          }
          body .patients-main { gap: 18px !important; }
          body .page-footer, body .roster-footer { display: none !important; }
        `;
        doc.head.appendChild(style);
      }

      const resizeFrame = () => {
        const height = Math.max(520, doc.documentElement.scrollHeight, doc.body?.scrollHeight || 0);
        frame.style.height = height + "px";
      };

      if (moduleResizeObserver) moduleResizeObserver.disconnect();
      if (typeof ResizeObserver !== "undefined") {
        moduleResizeObserver = new ResizeObserver(resizeFrame);
        moduleResizeObserver.observe(doc.documentElement);
        if (doc.body) moduleResizeObserver.observe(doc.body);
      }
      resizeFrame();
    } catch (error) {
      console.error("Unable to apply shared module layout:", error);
    }
  }

  frame.addEventListener("load", applyEmbeddedLayout);

  function openModule(path) {
    const module = modules[path];
    if (!module) return;
    mainSections.forEach(section => { section.hidden = true; });
    if (profilePanel) profilePanel.hidden = true;
    workspace.hidden = false;
    if (frame.dataset.path !== path) {
      frame.dataset.path = path;
      frame.src = path;
    } else {
      applyEmbeddedLayout();
    }
    if (headerTitle) headerTitle.textContent = module.title;
    if (headerSubtitle) headerSubtitle.textContent = module.subtitle;
    nav.querySelectorAll("a").forEach(link => link.classList.remove("active"));
    const activeLink = nav.querySelector(`a[href="${path}"]`);
    activeLink?.classList.add("active");
    const profileLink = document.getElementById("staff-profile-nav");
    profileLink?.classList.remove("active");
  }

  nav.querySelectorAll("a").forEach(link => {
    const href = link.getAttribute("href");
    if (modules[href]) {
      link.addEventListener("click", event => {
        event.preventDefault();
        openModule(href);
      });
    } else if (link.textContent.trim() === "Wards / Units") {
      link.addEventListener("click", event => event.preventDefault());
    }
  });

  dashboardLink.addEventListener("click", event => {
    event.preventDefault();
    workspace.hidden = true;
    if (headerTitle) headerTitle.textContent = "Dashboard";
    if (headerSubtitle) headerSubtitle.textContent = "Hospital Nursing Administration";
    nav.querySelectorAll("a").forEach(link => link.classList.remove("active"));
    dashboardLink.classList.add("active");
    if (profilePanel) profilePanel.hidden = true;
    mainSections.forEach(section => {
      section.hidden = originalVisibility.get(section);
    });
  });
}

export function setupMobileSidebar() {
  const sidebar = document.querySelector(".sidebar");
  const toggle = document.querySelector(".sidebar-toggle");
  if (!sidebar || !toggle) return;
  toggle.addEventListener("click", () => {
    const isOpen = sidebar.classList.toggle("mobile-open");
    toggle.setAttribute("aria-expanded", String(isOpen));
    toggle.textContent = isOpen ? "✕ Close Menu" : "☰ Menu";
  });
  sidebar.querySelectorAll(".sidebar-nav a").forEach(link => {
    link.addEventListener("click", () => {
      if (window.matchMedia("(max-width: 650px)").matches) {
        sidebar.classList.remove("mobile-open");
        toggle.setAttribute("aria-expanded", "false");
        toggle.textContent = "☰ Menu";
      }
    });
  });
}
