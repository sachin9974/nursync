
import { getSession, getProfile, logout } from "./core/auth.js";
import { supabase } from "./core/supabase.js";
import { renderRoleSidebar } from "./components/role-sidebar-renderer.js?v=settings-compact-20261224-2";
import { createNurSyncRuntime } from "./application/runtime.js";
import { getStaffDashboardOnboarding } from "./application/use-cases/staff-onboarding-workflows.js";
import { invokeNurSyncEdgeFunction } from "./application/use-cases/invoke-edge-function.js";
 
// Mobile sidebar behavior is registered once after role setup via staff-navigation.js.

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
    appRuntime = createNurSyncRuntime({ profile });
    if (!appRuntime.policyCatalog.evaluate("dashboard.view", profile)) {
      throw new Error("Dashboard access is not available for this role.");
    }
    if (profile.role !== "super_admin") {
      await appRuntime.controlPlane.getTenantContext();
    }

    adminName.textContent = profile.full_name || "User";
    adminRole.textContent = roleNames[profile.role];

    // ROLE-BASED SIDEBAR: STAFF NURSE ONLY SEES THEIR REQUIRED MODULES
    if (staffProfileNav) {
      staffProfileNav.hidden = profile.role !== "staff_nurse";
    }
    const patientsNav = document.getElementById("patients-nav");
    if (patientsNav && profile.role === "staff_nurse") {
      patientsNav.href = "my-assigned-patients.html";
      patientsNav.textContent = "My Assigned Patients";
    }
    const staffWardAssignmentNav = document.getElementById("staff-ward-assignment-nav");
    if (staffWardAssignmentNav) staffWardAssignmentNav.hidden = profile.role !== "ward_incharge";
    const patientAssignmentNav = document.getElementById("patient-assignment-nav");
    if (patientAssignmentNav) patientAssignmentNav.hidden = profile.role !== "ward_incharge";
    const nursingHandoverNav = document.getElementById("nursing-handover-nav");
    if (nursingHandoverNav) nursingHandoverNav.hidden = !["staff_nurse", "assistant_nursing_superintendent", "deputy_superintendent", "nursing_superintendent"].includes(profile.role);
    if (staffOnboardingPanel) {
      staffOnboardingPanel.hidden = true;
    }

    // Staff Nurse sees only the eight agreed sidebar destinations.
    if (profile.role === "staff_nurse") {
      const hiddenStaffLinks = ["Nursing Staff", "Nursing Department", "Staff Profile Verification", "User Account Management"];
      document.querySelectorAll("#main-sidebar-nav a").forEach(link => {
        if (hiddenStaffLinks.includes(link.textContent.trim())) link.hidden = true;
      });
    }
    configureRoleDashboard(profile.role);
    const roleNav = document.getElementById("main-sidebar-nav");
    staffProfileNav = roleNav?.querySelector("#staff-profile-nav") || null;
    dashboardNav = roleNav?.querySelector('a[href="dashboard.html"]') || null;
    accountNav = roleNav?.querySelector("#account-nav") || null;
    staffProfileReviewNav = roleNav?.querySelector("#staff-profile-review-nav") || null;
    // Load the small shared navigation helper only after the authenticated role is known.
    const staffNavigation = await import("./features/dashboard/staff-navigation.js");
    staffNavigation.setupMobileSidebar();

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
    setupSettingsNavigation(profile.role);
    if (profile.role !== "super_admin") {
      const { initializeUserSettings } = await import("./features/dashboard/user-settings.js?v=20261224-1");
      initializeUserSettings({ supabase, profile: currentProfile, roleNames });
    }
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
      staffNavigation.hideStaffNurseDashboardCards();
      loadStaffDashboardOverview({ supabase, profile: currentProfile });
      staffNavigation.setupStaffProfileNavigation({ staffOnboardingPanel, staffProfileNav, dashboardNav });
      staffNavigation.setupStaffNurseModuleNavigation();
    }

    // Staff Nurse profile navigation and summary are managed by this dashboard module.

  } catch (error) {
    console.error("Dashboard verification error:", error);

    try {
      await logout();
    } catch (logoutError) {
      console.error("Session cleanup failed:", logoutError);
    }

    window.location.replace("login.html");
  }
}

// HR MANAGER: LIVE, HOSPITAL-SCOPED STAFF OVERVIEW
// ROLE-SPECIFIC DASHBOARD MENU AND HOME VIEW
function configureRoleDashboard(role) {
  const nav = document.getElementById("main-sidebar-nav");
  if (!nav) return;

  if (String(role || "").trim().toLowerCase() === "super_admin") {
    renderRoleSidebar(nav, role);
    const welcome = document.querySelector(".welcome-section");
    if (welcome) {
      const heading = welcome.querySelector("h2");
      const description = welcome.querySelector("p");
      if (heading) heading.textContent = "Super Admin Dashboard";
      if (description) description.textContent = "View operations for the hospital assigned to your account.";
    }
  }

  if (String(role || "").trim().toLowerCase() === "nursing_superintendent") {
    // NS dashboard exposes only the overview and its pending-action shortcuts.
    document.querySelector(".welcome-section")?.removeAttribute("hidden");
    document.querySelector('section.dashboard-cards[aria-label="Dashboard summary"]')?.setAttribute("hidden", "");
    document.querySelectorAll(".dashboard-main > .dashboard-content").forEach(section => {
      if (section.id !== "account-management") section.hidden = true;
    });
    ["ns-dashboard-overview", "ns-pending-actions"].forEach(id => {
      const section = document.getElementById(id);
      if (section) section.hidden = false;
    });
    const pageHeading = document.querySelector(".dashboard-header h1");
    const pageSubtitle = document.querySelector(".dashboard-header p");
    if (pageHeading) pageHeading.textContent = "Nursing Superintendent Dashboard";
    if (pageSubtitle) pageSubtitle.textContent = "Nursing operations and management";
    renderRoleSidebar(nav, role);
  }

  if (String(role || "").trim().toLowerCase() === "hr_manager") {
    renderRoleSidebar(nav, role);
    const staffModuleTitle = document.querySelector('.dashboard-module-card[href="nursing_staff.html"] h3');
    if (staffModuleTitle) staffModuleTitle.textContent = "Staff Management";
    const staffModuleDescription = document.querySelector('.dashboard-module-card[href="nursing_staff.html"] p');
    if (staffModuleDescription) staffModuleDescription.textContent = "Manage nursing employee onboarding and document verification.";


    ["roster", "reports", "account-management"].forEach(sectionId => {
      const section = document.getElementById(sectionId);
      if (section) section.hidden = true;
    });
    const summary = document.querySelector('section.dashboard-cards[aria-label="Dashboard summary"]');
    if (summary) summary.hidden = true;
    document.querySelectorAll(".dashboard-content").forEach(section => {
      if (section.id === "staff-profile-review") return;
      if (section.id === "account-management") {
        section.hidden = true;
        return;
      }
      const heading = section.querySelector(":scope > h2");
      if (heading?.textContent.trim() === "Nursing Operations") section.hidden = true;
    });
    const roleOverview = document.getElementById("role-dashboard-overview");
    if (roleOverview) roleOverview.hidden = false;
    const welcome = document.querySelector(".welcome-section");
    if (welcome) {
      const heading = welcome.querySelector("h2");
      const description = welcome.querySelector("p");
      if (heading) heading.textContent = "HR Dashboard";
      if (description) description.textContent =
        "Manage nursing staff records, review submitted profiles and verify required documents.";
    }
  }

  const roleKey = String(role || "").trim().toLowerCase();
  if (["hospital_admin", "deputy_superintendent", "assistant_nursing_superintendent", "ward_incharge"].includes(roleKey)) {
    const genericSummary = document.querySelector('section.dashboard-cards[aria-label="Dashboard summary"]');
    const roleOverview = document.getElementById("role-dashboard-overview");
    if (genericSummary) genericSummary.hidden = true;
    if (roleOverview) roleOverview.hidden = false;
  }
  if (["hospital_admin", "deputy_superintendent", "assistant_nursing_superintendent", "ward_incharge", "staff_nurse"].includes(roleKey)) {
    renderRoleSidebar(nav, roleKey);
  }
}

// KEEP THE NURSING SUPERINTENDENT HOME DASHBOARD CLEAN.
// Account Management remains available from its sidebar link, but is not appended to the home view.
function setupNsDashboardVisibility() {
  const welcome = document.querySelector(".welcome-section");
  const overview = document.getElementById("ns-dashboard-overview");
  const pending = document.getElementById("ns-pending-actions");
  const account = document.getElementById("account-management");
  const assignments = document.getElementById("ns-ward-assignments");
  const overviewGrid = document.getElementById("ns-overview-cards");

  document.querySelectorAll(".dashboard-main .dashboard-cards").forEach(grid => {
    if (grid !== overviewGrid) grid.hidden = true;
  });
  if (overviewGrid) overviewGrid.hidden = false;

  const showHome = () => {
    if (welcome) welcome.hidden = false;
    if (account) account.hidden = true;
    if (assignments) assignments.hidden = true;
    [overview, pending].forEach(section => {
      if (section) section.hidden = false;
    });
    document.querySelectorAll(".dashboard-main > .dashboard-content").forEach(section => {
      if (section.id !== "account-management") section.hidden = true;
    });
  };

  const showAccounts = () => {
    if (welcome) welcome.hidden = true;
    [overview, pending].forEach(section => {
      if (section) section.hidden = true;
    });
    if (assignments) assignments.hidden = true;
    if (account) account.hidden = false;
    account?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const accountLink = document.querySelector('#main-sidebar-nav a[href="dashboard.html#account-management"]');
  const dashboardLink = document.querySelector('#main-sidebar-nav a[href="dashboard.html"]');
  const assignmentsLink = document.querySelector('a[href="dashboard.html#ns-ward-assignments"]');

  const showAssignments = () => {
    if (welcome) welcome.hidden = true;
    [overview, pending].forEach(section => {
      if (section) section.hidden = true;
    });
    if (account) account.hidden = true;
    if (assignments) assignments.hidden = false;
    assignments?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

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


function setupSettingsNavigation(role) {
  if (role === "super_admin") return;
  const section = document.getElementById("settings");
  const nav = document.getElementById("main-sidebar-nav");
  const settingsLink = nav?.querySelector('a[href="dashboard.html#settings"]');
  const dashboardLink = nav?.querySelector('a[href="dashboard.html"]');
  if (!section || !settingsLink) return;
  const showSettings = () => {
    document.querySelector(".welcome-section")?.setAttribute("hidden", "");
    document.querySelectorAll(".dashboard-main > section, .dashboard-main > .dashboard-content").forEach(item => {
      if (item.id !== "settings") item.hidden = true;
    });
    section.hidden = false;
    settingsLink.classList.add("active");
    dashboardLink?.classList.remove("active");
    section.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  settingsLink.addEventListener("click", event => {
    event.preventDefault();
    history.replaceState(null, "", "dashboard.html#settings");
    showSettings();
  });
  if (window.location.hash === "#settings") showSettings();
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


 


