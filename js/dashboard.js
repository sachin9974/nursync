import { setupSharedNavigation } from "./components/shared-navigation.js?v=20261224-menu-stability-2";
setupSharedNavigation();

import { getSession, getProfile, logout } from "./core/auth.js";
import { supabase } from "./core/supabase.js";
import { renderRoleSidebar } from "./components/role-sidebar-renderer.js?v=20261224-staff-login-fix-3";
import { createNurSyncRuntime } from "./application/runtime.js";
import { getStaffDashboardOnboarding } from "./application/use-cases/staff-onboarding-workflows.js";
import { invokeNurSyncEdgeFunction } from "./application/use-cases/invoke-edge-function.js";
const adminName = document.getElementById("admin-name");
const adminRole = document.getElementById("admin-role");
const logoutButton = document.getElementById("logout-button");

const accountSection = document.getElementById("account-management");
let accountNav = document.getElementById("account-nav");
const accountMessage = document.getElementById("account-message");

const hospitalAdminForm = document.getElementById("hospital-admin-form");
const superintendentForm = document.getElementById("superintendent-form");
const supervisorRequestForm = document.getElementById("supervisor-request-form");
const supervisorRequestsPanel = document.getElementById("supervisor-requests-panel");

const requestsList = document.getElementById("supervisor-requests-list");
const requestsMessage = document.getElementById("requests-message");
const refreshRequestsButton = document.getElementById("refresh-requests");

// Staff Nurse profile workspace inside the dashboard shell.
const staffOnboardingPanel = document.getElementById("staff-onboarding");

// MY PROFILE NAVIGATION
let staffProfileNav = document.getElementById("staff-profile-nav");
let dashboardNav = document.querySelector('#main-sidebar-nav a[href="dashboard.html"]');

let staffProfileReviewNav = document.getElementById("staff-profile-review-nav");
const staffProfileReviewPanel = document.getElementById("staff-profile-review");
const staffProfileReviewMessage = document.getElementById("staff-profile-review-message");
const pendingStaffProfilesList = document.getElementById("pending-staff-profiles-list");
const refreshStaffProfilesButton = document.getElementById("refresh-staff-profiles");

let currentProfile = null;
let appRuntime = null;
let refreshNsInvitations = null;
let refreshNsSupervisorRequests = null;
let dashboardProfileVerified = false;

const roleNames = {
  super_admin: "Super Administrator",
  hospital_admin: "Hospital Administrator",
  hr_manager: "HR Manager",
  nursing_superintendent: "Nursing Superintendent",
  deputy_superintendent: "Deputy Nursing Superintendent",
  assistant_nursing_superintendent: "Assistant Nursing Superintendent",
  ward_incharge: "Ward Incharge",
  staff_nurse: "Staff Nurse"
};

function showMessage(element, message, type = "info") {
  if (!element) return;
  element.textContent = message;
  element.className = `form-message ${type}`;
}

function setFormLoading(form, loading, loadingText = "Processing...") {
  const button = form.querySelector('button[type="submit"]');
  if (!button) return;

  if (loading) {
    button.dataset.originalText = button.textContent;
    button.textContent = loadingText;
    button.disabled = true;
  } else {
    button.textContent = button.dataset.originalText || "Submit";
    button.disabled = false;
  }
}

async function invokeFunction(functionName, body) {
  return invokeNurSyncEdgeFunction({ supabase, functionName, body });
}

// STAFF NURSE WORKSPACE NAVIGATION
function setupStaffNurseNavigation({ profilePanel, profileLink, homeLink }) {
  const main = document.querySelector(".dashboard-main");
  const header = main?.querySelector(".dashboard-header");
  if (!main || !profilePanel) return;

  const sections = Array.from(main.children).filter(node => node !== header);
  const initialVisibility = new Map(sections.map(node => [node, node.hidden]));

  const showProfile = () => {
    sections.forEach(node => { node.hidden = node !== profilePanel; });
    profilePanel.hidden = false;
    profileLink?.classList.add("active");
    profileLink?.setAttribute("aria-current", "page");
    homeLink?.classList.remove("active");
    homeLink?.removeAttribute("aria-current");
    if (window.location.hash !== "#staff-onboarding") {
      history.replaceState(null, "", "dashboard.html#staff-onboarding");
    }
    loadStaffOnboarding();
  };

  const showDashboard = () => {
    sections.forEach(node => { node.hidden = initialVisibility.get(node); });
    profileLink?.classList.remove("active");
    profileLink?.removeAttribute("aria-current");
    homeLink?.classList.add("active");
    homeLink?.setAttribute("aria-current", "page");
  };

  profileLink?.addEventListener("click", event => {
    event.preventDefault();
    showProfile();
  });
  homeLink?.addEventListener("click", event => {
    if (window.location.hash === "#staff-onboarding") {
      event.preventDefault();
      history.replaceState(null, "", "dashboard.html");
      showDashboard();
    }
  });

  if (window.location.hash === "#staff-onboarding") showProfile();
}

// DASHBOARD ACCESS PROTECTION
async function protectDashboard() {
  try {
    const session = await getSession();

    if (!session) {
      window.location.replace("login.html");
      return;
    }

    const profile = await getProfile(session);

    if (!profile || !roleNames[profile.role]) {
      alert("Unauthorized dashboard access.");
      await logout();
      window.location.replace("login.html");
      return;
    }

    currentProfile = profile;
    dashboardProfileVerified = true;
    appRuntime = createNurSyncRuntime({ profile });
    if (!appRuntime.policyCatalog.evaluate("dashboard.view", profile)) {
      throw new Error("Dashboard access is not available for this role.");
    }
    if (profile.role !== "super_admin") {
      await appRuntime.controlPlane.getTenantContext();
    }

    adminName.textContent = profile.full_name || "User";
    adminRole.textContent = roleNames[profile.role];

    // The role-menu configuration is the single source of truth for sidebar links.
    // No sidebar item is hidden or rewritten after the menu is rendered.
    if (staffOnboardingPanel) {
      staffOnboardingPanel.hidden = true;
    }
    configureRoleDashboard(profile.role);
    const { initializeUserSettings } = await import("./features/dashboard/user-settings.js?v=settings-fix-20261224-1");
    setupSettingsWorkspace({ profile, supabase, roleNames, initializeUserSettings });
    const roleNav = document.getElementById("main-sidebar-nav");
    staffProfileNav = roleNav?.querySelector("#staff-profile-nav") || null;
    dashboardNav = roleNav?.querySelector('a[href="dashboard.html"]') || null;
    accountNav = roleNav?.querySelector("#account-nav") || null;
    staffProfileReviewNav = roleNav?.querySelector("#staff-profile-review-nav") || null;
if (profile.role === "nursing_superintendent") {
      const { loadNsDashboardOverview } = await import("./features/dashboard/nursing-superintendent-overview.js");
      loadNsDashboardOverview({ supabase, profile: currentProfile });
    }
    if (profile.role === "hr_manager") {
      const { initializeHrDashboardOverview } = await import("./features/dashboard/hr-overview.js");
      initializeHrDashboardOverview({ supabase, profile: currentProfile });
    }
    if (["hospital_admin", "deputy_superintendent", "assistant_nursing_superintendent", "ward_incharge"].includes(profile.role)) {
      const { initializeRoleDashboardOverview } = await import("./features/dashboard/role-overview.js");
      initializeRoleDashboardOverview({ supabase, profile: currentProfile });
    }

    await configureAccountManagement(profile.role);
    if (["super_admin", "hospital_admin", "nursing_superintendent"].includes(profile.role)) {
      const { initializeAccountFormActions } = await import("./features/dashboard/account-form-actions.js");
      initializeAccountFormActions({
        profile: currentProfile,
        hospitalAdminForm,
        superintendentForm,
        supervisorRequestForm,
        accountMessage,
        invokeFunction,
        showMessage,
        setFormLoading,
        refreshNsInvitations: () => refreshNsInvitations?.(),
        refreshNsSupervisorRequests: () => refreshNsSupervisorRequests?.()
      });
    }
    if (profile.role === "nursing_superintendent") setupNsDashboardVisibility();
    if (profile.role === "super_admin") {
      const { initializeSuperAdminDashboard } = await import("./features/dashboard/super-admin-overview.js?v=super-admin-overview-20261224-2");
      initializeSuperAdminDashboard({ supabase, profile: currentProfile });
    }
    if (["hr_manager", "hospital_admin"].includes(profile.role)) {
      const { initializeStaffProfileReview } = await import("./features/dashboard/staff-profile-review.js");
      initializeStaffProfileReview({
        role: profile.role,
        profile: currentProfile,
        supabase,
        invokeFunction,
        showMessage,
        formatOnboardingLabel,
        staffProfileReviewNav,
        staffProfileReviewPanel,
        staffProfileReviewMessage,
        pendingStaffProfilesList,
        refreshStaffProfilesButton
      });
    }

    if (profile.role === "staff_nurse") {
      const { loadStaffDashboardOverview } = await import("./features/dashboard/staff-nurse-overview.js");
      loadStaffDashboardOverview({ supabase, profile: currentProfile });
      setupStaffNurseNavigation({
        profilePanel: staffOnboardingPanel,
        profileLink: staffProfileNav,
        homeLink: dashboardNav
      });
    }

    // Staff Nurse profile navigation and summary are managed by this dashboard module.

  } catch (error) {
    console.error("Dashboard initialization error:", error);

    // A verified, active session must not be destroyed because a dashboard
    // module, optional widget, or role workspace failed to initialize.
    if (!dashboardProfileVerified) {
      try {
        await logout();
      } catch (logoutError) {
        console.error("Invalid-session cleanup failed:", logoutError);
      }
      window.location.replace("login.html");
      return;
    }

    const main = document.querySelector(".dashboard-main");
    if (main) {
      let notice = document.getElementById("dashboard-initialization-error");
      if (!notice) {
        notice = document.createElement("div");
        notice.id = "dashboard-initialization-error";
        notice.className = "form-message error";
        notice.setAttribute("role", "alert");
        const header = main.querySelector(".dashboard-header");
        if (header?.nextSibling) main.insertBefore(notice, header.nextSibling);
        else main.prepend(notice);
      }
      notice.textContent = "Dashboard ka ek section load nahi ho paya. Aapka login active hai; page refresh karein ya support se sampark karein.";
    }
  }
}

// SETTINGS WORKSPACE: explicit navigation and initialization for every permitted role.
function setupSettingsWorkspace({ profile, supabase, roleNames, initializeUserSettings }) {
  if (!profile || profile.role === "super_admin") return;

  const main = document.querySelector(".dashboard-main");
  const settings = document.getElementById("settings");
  const nav = document.getElementById("main-sidebar-nav");
  const settingsLink = nav?.querySelector('a[href="dashboard.html#settings"]');
  const dashboardLink = nav?.querySelector('a[href="dashboard.html"]');
  if (!main || !settings || !settingsLink) return;

  const header = main.querySelector(".dashboard-header");
  const workspaceChildren = Array.from(main.children).filter(node => node !== header);
  const originalVisibility = new Map(workspaceChildren.map(node => [node, node.hidden]));

  const openSettings = () => {
    workspaceChildren.forEach(node => { node.hidden = node !== settings; });
    settings.hidden = false;
    settingsLink.classList.add("active");
    settingsLink.setAttribute("aria-current", "page");
    dashboardLink?.classList.remove("active");
    dashboardLink?.removeAttribute("aria-current");
    if (window.location.hash !== "#settings") {
      history.replaceState(null, "", "dashboard.html#settings");
    }
  };

  const closeSettings = () => {
    workspaceChildren.forEach(node => { node.hidden = originalVisibility.get(node); });
    settings.hidden = true;
    settingsLink.classList.remove("active");
    settingsLink.removeAttribute("aria-current");
  };

  settingsLink.addEventListener("click", event => {
    event.preventDefault();
    openSettings();
  });

  dashboardLink?.addEventListener("click", () => {
    if (window.location.hash === "#settings") {
      closeSettings();
      history.replaceState(null, "", "dashboard.html");
    }
  });

  if (window.location.hash === "#settings") openSettings();

  initializeUserSettings({ supabase, profile, roleNames });
}

// HR MANAGER: LIVE, HOSPITAL-SCOPED STAFF OVERVIEW
// ROLE-SPECIFIC DASHBOARD MENU AND HOME VIEW
function configureRoleDashboard(role) {
  const nav = document.getElementById("main-sidebar-nav");
  if (!nav) return;

  const roleKey = String(role || "").trim().toLowerCase();
  const welcome = document.querySelector(".welcome-section");
  const welcomeHeading = welcome?.querySelector("h2");
  const welcomeDescription = welcome?.querySelector("p");
  const genericSummary = document.querySelector('section.dashboard-cards[aria-label="Dashboard summary"]');
  const roleOverview = document.getElementById("role-dashboard-overview");

  if (roleKey === "super_admin") {
    renderRoleSidebar(nav, roleKey);
    if (welcomeHeading) welcomeHeading.textContent = "Super Admin Dashboard";
    if (welcomeDescription) welcomeDescription.textContent = "View the assigned hospital's read-only summary.";
    return;
  }

  if (genericSummary) genericSummary.hidden = true;

  if (roleKey === "nursing_superintendent") {
    const pageHeading = document.querySelector(".dashboard-header h1");
    const pageSubtitle = document.querySelector(".dashboard-header p");
    if (pageHeading) pageHeading.textContent = "Nursing Superintendent Dashboard";
    if (pageSubtitle) pageSubtitle.textContent = "Nursing administration and management";
    renderRoleSidebar(nav, roleKey);
    return;
  }

  if (roleKey === "hr_manager") {
    if (welcomeHeading) welcomeHeading.textContent = "HR Dashboard";
    if (welcomeDescription) welcomeDescription.textContent =
      "Manage nursing staff records, review submitted profiles and verify required documents.";
    renderRoleSidebar(nav, roleKey);
    return;
  }

  if (["hospital_admin", "deputy_superintendent", "assistant_nursing_superintendent", "ward_incharge"].includes(roleKey)) {
    if (roleOverview) roleOverview.hidden = false;
    renderRoleSidebar(nav, roleKey);
    return;
  }

  if (roleKey === "staff_nurse") {
    renderRoleSidebar(nav, roleKey);
  }
}

// NURSING SUPERINTENDENT HOME AND WORKSPACE NAVIGATION
function setupNsDashboardVisibility() {
  const welcome = document.querySelector(".welcome-section");
  const overview = document.getElementById("ns-dashboard-overview");
  const account = document.getElementById("account-management");
  const assignments = document.getElementById("ns-ward-assignments");
  const overviewGrid = document.getElementById("ns-overview-cards");

  document.querySelectorAll(".dashboard-main .dashboard-cards").forEach(grid => {
    if (grid !== overviewGrid) grid.hidden = true;
  });
  if (overviewGrid) overviewGrid.hidden = false;

  const showHome = () => {
    if (welcome) welcome.hidden = false;
    if (overview) overview.hidden = false;
    if (account) account.hidden = true;
    if (assignments) assignments.hidden = true;
    document.querySelectorAll(".dashboard-main > .dashboard-content").forEach(section => {
      if (section.id !== "account-management" && section.id !== "ns-ward-assignments") section.hidden = true;
    });
  };

  const showAccounts = () => {
    if (welcome) welcome.hidden = true;
    if (overview) overview.hidden = true;
    if (assignments) assignments.hidden = true;
    if (account) account.hidden = false;
    account?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const showAssignments = () => {
    if (welcome) welcome.hidden = true;
    if (overview) overview.hidden = true;
    if (account) account.hidden = true;
    if (assignments) assignments.hidden = false;
    assignments?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const accountLink = document.querySelector('#main-sidebar-nav a[href="dashboard.html#account-management"]');
  const dashboardLink = document.querySelector('#main-sidebar-nav a[href="dashboard.html"]');
  const assignmentsLink = document.querySelector('#main-sidebar-nav a[href="dashboard.html#ns-ward-assignments"]');

  if (accountLink && !accountLink.dataset.nsNavigationReady) {
    accountLink.dataset.nsNavigationReady = "true";
    accountLink.addEventListener("click", event => {
      event.preventDefault();
      history.replaceState(null, "", "dashboard.html#account-management");
      showAccounts();
      accountLink.classList.add("active");
      dashboardLink?.classList.remove("active");
    });
  }

  if (assignmentsLink && !assignmentsLink.dataset.nsNavigationReady) {
    assignmentsLink.dataset.nsNavigationReady = "true";
    assignmentsLink.addEventListener("click", event => {
      event.preventDefault();
      history.replaceState(null, "", "dashboard.html#ns-ward-assignments");
      showAssignments();
      accountLink?.classList.remove("active");
      dashboardLink?.classList.remove("active");
    });
  }

  if (dashboardLink && !dashboardLink.dataset.nsNavigationReady) {
    dashboardLink.dataset.nsNavigationReady = "true";
    dashboardLink.addEventListener("click", event => {
      event.preventDefault();
      history.replaceState(null, "", "dashboard.html");
      showHome();
      dashboardLink.classList.add("active");
      accountLink?.classList.remove("active");
    });
  }

  if (window.location.hash === "#account-management") showAccounts();
  else if (window.location.hash === "#ns-ward-assignments") showAssignments();
  else showHome();
}

// ROLE-BASED ACCOUNT MANAGEMENT
async function configureAccountManagement(role) {
  const allowedRoles = [
    "super_admin",
    "hospital_admin",
    "nursing_superintendent"
  ];

  if (!allowedRoles.includes(role)) return;

  accountSection.hidden = false;
  accountNav.hidden = false;

  if (role === "super_admin") {
    hospitalAdminForm.hidden = false;
    const adminAccountsPanel = document.getElementById("hospital-admin-accounts-panel");
    if (adminAccountsPanel) adminAccountsPanel.hidden = false;
    const { initializeHospitalAdminAccounts } = await import("./features/dashboard/hospital-admin-accounts.js");
    initializeHospitalAdminAccounts({
      profile: currentProfile,
      invokeFunction,
      showMessage
    });
  }

  if (role === "hospital_admin") {
    superintendentForm.hidden = false;
    supervisorRequestsPanel.hidden = false;

    const { initializeNsInvitationManager } = await import("./features/dashboard/ns-invitation-manager.js");
    refreshNsInvitations = initializeNsInvitationManager({
      supabase,
      profile: currentProfile,
      showMessage,
      invokeFunction,
      supervisorRequestsPanel
    });

    const { initializeSupervisorRequestReview } = await import("./features/dashboard/supervisor-request-review.js");
    initializeSupervisorRequestReview({
      supabase,
      profile: currentProfile,
      invokeFunction,
      showMessage,
      requestsList,
      requestsMessage,
      refreshRequestsButton
    });
  }

  if (role === "nursing_superintendent") {
    supervisorRequestForm.hidden = false;
    const { initializeNsSupervisorRequestForm } = await import("./features/dashboard/ns-supervisor-request-form.js");
    refreshNsSupervisorRequests = initializeNsSupervisorRequestForm({ supabase, profile: currentProfile, form: supervisorRequestForm });
    const { initializeNsRoleInvitationManager } = await import("./features/dashboard/ns-role-invitation-manager.js");
    initializeNsRoleInvitationManager({ supabase, profile: currentProfile, accountSection, invokeFunction, showMessage });
    const { initializeInchargeWardAssignment } = await import("./features/dashboard/incharge-ward-assignment.js");
    initializeInchargeWardAssignment({
      supabase,
      profile: currentProfile,
      workspaceSection: document.getElementById("ns-ward-assignments"),
      showMessage
    });
  }
}

// CREATE INVITATION PANEL WITHOUT CHANGING HTML


function formatOnboardingLabel(value) {
  if (!value) return "Not available";

  return String(value)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function addDocumentText(parent, label, value) {
  const paragraph = document.createElement("p");
  paragraph.textContent = `${label}: ${value || "—"}`;
  parent.appendChild(paragraph);
}

function renderStaffDocuments(documents) {
  onboardingDocumentList.replaceChildren();

  if (!documents || documents.length === 0) {
    onboardingDocumentCount.textContent = "0 documents uploaded.";

    const emptyMessage = document.createElement("p");
    emptyMessage.textContent = "No documents submitted yet.";
    onboardingDocumentList.appendChild(emptyMessage);
    return;
  }

  onboardingDocumentCount.textContent =
    `${documents.length} document(s) uploaded.`;

  documents.forEach((documentRecord) => {
    const card = document.createElement("article");
    card.className = "onboarding-document-item";

    const heading = document.createElement("h4");
    heading.textContent = formatOnboardingLabel(
      documentRecord.document_type
    );

    const fileName = document.createElement("p");
    fileName.textContent = `File: ${documentRecord.file_name || "Not available"}`;

    const status = document.createElement("p");
    status.textContent =
      `Verification: ${formatOnboardingLabel(documentRecord.verification_status)}`;

    card.append(heading, fileName, status);

    if (documentRecord.uploaded_at) {
      addDocumentText(
        card,
        "Uploaded",
        new Date(documentRecord.uploaded_at).toLocaleString()
      );
    }

    if (documentRecord.reviewed_at) {
      addDocumentText(
        card,
        "Reviewed",
        new Date(documentRecord.reviewed_at).toLocaleString()
      );
    }

    if (documentRecord.review_remarks) {
      addDocumentText(
        card,
        "HR Remarks",
        documentRecord.review_remarks
      );
    }

    onboardingDocumentList.appendChild(card);
  });
}

function renderStaffApproval(staff) {
  onboardingRejectionReason.hidden = true;
  onboardingRejectionReason.textContent = "";

  if (staff.approved_at) {
    onboardingHrStatus.textContent =
      `Your profile has been approved. Approval date: ${new Date(staff.approved_at).toLocaleString()}`;
  } else if (staff.profile_submitted_at) {
    onboardingHrStatus.textContent =
      "Your profile has been submitted and is awaiting HR review.";
  } else {
    onboardingHrStatus.textContent =
      "Your profile has not yet been submitted for HR approval.";
  }

  if (staff.rejection_reason) {
    onboardingRejectionReason.hidden = false;
    onboardingRejectionReason.textContent =
      `HR Feedback: ${staff.rejection_reason}`;
  }
}

async function loadStaffOnboarding() {
  if (currentProfile?.role !== "staff_nurse") return;

  staffOnboardingPanel.hidden = false;
  onboardingLoading.hidden = false;
  onboardingDetails.hidden = true;
  onboardingError.hidden = true;

  showMessage(
    onboardingLoading,
    "Loading your onboarding details...",
    "info"
  );

  try {
    if (!currentProfile.id || !currentProfile.hospital_id) {
      throw new Error(
        "Your account profile is missing required information. Please contact your hospital administrator."
      );
    }

    const { staff, documents } = await getStaffDashboardOnboarding({ supabase, profile: currentProfile });

    onboardingTempId.textContent =
      staff.temp_employee_id || staff.employee_id || "Not Assigned";

    onboardingPermanentId.textContent =
      staff.permanent_employee_id || "Not Assigned";

    onboardingStatus.textContent =
      formatOnboardingLabel(staff.onboarding_status);

    onboardingProfileStatus.textContent =
      staff.profile_submitted_at
        ? `Submitted on ${new Date(staff.profile_submitted_at).toLocaleDateString()}`
        : "Not Submitted";

    renderStaffDocuments(documents || []);
    renderStaffApproval(staff);

    onboardingLoading.hidden = true;
    onboardingError.hidden = true;
    onboardingDetails.hidden = false;

  } catch (error) {
    console.error("Staff onboarding load failed:", error);

    onboardingLoading.hidden = true;
    onboardingDetails.hidden = true;
    onboardingError.hidden = false;

    showMessage(
      onboardingError,
      error.message || "Unable to load onboarding details.",
      "error"
    );
  }
}


// ------------------------------
// HR STAFF PROFILE VERIFICATION
// ------------------------------

// ------------------------------
// EXISTING ACCOUNT WORKFLOWS
// ------------------------------

// LOGOUT
logoutButton.addEventListener("click", async () => {
  try {
    await logout();
    window.location.replace("login.html");
  } catch (error) {
    alert("Logout Error: " + error.message);
  }
});

protectDashboard();


 


