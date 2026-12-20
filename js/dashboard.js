
import { getSession, getProfile, logout } from "./auth.js";
import { supabase } from "./supabase.js";

const adminName = document.getElementById("admin-name");
const adminRole = document.getElementById("admin-role");
const logoutButton = document.getElementById("logout-button");

const accountSection = document.getElementById("account-management");
const accountNav = document.getElementById("account-nav");
const accountMessage = document.getElementById("account-message");

const hospitalAdminForm = document.getElementById("hospital-admin-form");
const superintendentForm = document.getElementById("superintendent-form");
const supervisorRequestForm = document.getElementById("supervisor-request-form");
const supervisorRequestsPanel = document.getElementById("supervisor-requests-panel");

const requestsList = document.getElementById("supervisor-requests-list");
const requestsMessage = document.getElementById("requests-message");
const refreshRequestsButton = document.getElementById("refresh-requests");

// STAFF NURSE ONBOARDING ELEMENTS
const staffOnboardingPanel = document.getElementById("staff-onboarding");
const onboardingLoading = document.getElementById("onboarding-loading");
const onboardingError = document.getElementById("onboarding-error");
const onboardingDetails = document.getElementById("onboarding-details");
const onboardingTempId = document.getElementById("onboarding-temp-id");
const onboardingPermanentId = document.getElementById("onboarding-permanent-id");
const onboardingStatus = document.getElementById("onboarding-status");
const onboardingProfileStatus = document.getElementById("onboarding-profile-status");
const onboardingDocumentCount = document.getElementById("onboarding-document-count");
const onboardingDocumentList = document.getElementById("onboarding-document-list");
const onboardingHrStatus = document.getElementById("onboarding-hr-status");
const onboardingRejectionReason = document.getElementById("onboarding-rejection-reason");

// MY PROFILE NAVIGATION
const staffProfileNav = document.getElementById("staff-profile-nav");
const dashboardNav = document.querySelector('#main-sidebar-nav a[href="dashboard.html"]');

const staffProfileReviewNav = document.getElementById("staff-profile-review-nav");
const staffProfileReviewPanel = document.getElementById("staff-profile-review");
const staffProfileReviewMessage = document.getElementById("staff-profile-review-message");
const pendingStaffProfilesList = document.getElementById("pending-staff-profiles-list");
const refreshStaffProfilesButton = document.getElementById("refresh-staff-profiles");

let currentProfile = null;
let nsInvitationPanel = null;
let nsInvitationList = null;
let nsInvitationMessage = null;
let inchargeWardAssignmentPanel = null;
let inchargeWardAssignee = null;
let inchargeWardOptions = null;
let inchargeWardAssignmentMessage = null;
let inchargeWardProfiles = [];
let inchargeWardList = [];

const roleNames = {
  super_admin: "Super Administrator",
  hospital_admin: "Hospital Administrator",
  hr_manager: "HR Manager",
  nursing_superintendent: "Nursing Superintendent",
  deputy_superintendent: "Deputy Nursing Superintendent",
  nursing_supervisor: "Nursing Supervisor",
  ward_incharge: "Ward Incharge",
  staff_nurse: "Staff Nurse",
  quality_manager: "Quality Manager"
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
  const { data, error } = await supabase.functions.invoke(functionName, {
    body
  });

  if (error) {
    let message = error.message || "Request failed";

    if (error.context && typeof error.context.json === "function") {
      try {
        const details = await error.context.json();
        message = details.error || details.message || message;
      } catch {
        // Keep original error.
      }
    }

    throw new Error(message);
  }

  if (data?.error) throw new Error(data.error);

  return data;
}

// DASHBOARD ACCESS PROTECTION
async function protectDashboard() {
  try {
    const session = await getSession();

    if (!session) {
      window.location.replace("login.html");
      return;
    }

    const profile = await getProfile();

    if (!profile || !roleNames[profile.role]) {
      alert("Unauthorized dashboard access.");
      await logout();
      window.location.replace("login.html");
      return;
    }

    currentProfile = profile;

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
    if (nursingHandoverNav) nursingHandoverNav.hidden = !["staff_nurse", "nursing_supervisor", "deputy_superintendent", "nursing_superintendent"].includes(profile.role);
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
    if (profile.role === "nursing_superintendent") loadNsDashboardOverview();
    if (profile.role === "hr_manager") {
      createHrDashboardOverview();
      loadHrDashboardOverview();
    }
    setupMobileSidebar();

    configureAccountManagement(profile.role);
    if (profile.role === "nursing_superintendent") setupNsDashboardVisibility();
    if (profile.role === "super_admin") setupSuperAdminNavigation();
    if (profile.role === "super_admin") loadSuperAdminDashboardSummary();
    configureStaffProfileReview(profile.role);

    if (profile.role === "staff_nurse") {
      hideStaffNurseDashboardCards();
      loadStaffDashboardOverview();
      setupStaffProfileNavigation();
      setupStaffNurseModuleNavigation();
    }

    // Staff Nurse profile form is initialized by staff-onboarding.js inside this dashboard.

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
function createHrDashboardOverview() {
  if (document.getElementById("hr-dashboard-overview")) return;

  const section = document.createElement("section");
  section.id = "hr-dashboard-overview";
  section.className = "hr-overview-section";

  const heading = document.createElement("h2");
  heading.textContent = "Staff Overview";

  const description = document.createElement("p");
  description.textContent = "Live counts from this hospital's nursing staff records and document reviews.";

  const grid = document.createElement("div");
  grid.className = "hr-dashboard-cards";
  grid.id = "hr-dashboard-cards";

  const message = document.createElement("p");
  message.id = "hr-dashboard-message";
  message.className = "form-message";
  message.setAttribute("role", "status");
  message.setAttribute("aria-live", "polite");

  section.append(heading, description, grid, message);
  const reviewPanel = document.getElementById("staff-profile-review");
  if (reviewPanel?.parentNode) reviewPanel.parentNode.insertBefore(section, reviewPanel);
}

async function loadHrDashboardOverview() {
  if (currentProfile?.role !== "hr_manager" || !currentProfile.hospital_id) return;

  const grid = document.getElementById("hr-dashboard-cards");
  const message = document.getElementById("hr-dashboard-message");
  if (!grid || !message) return;

  message.textContent = "Loading live staff counts...";
  grid.replaceChildren();

  const hospitalId = currentProfile.hospital_id;
  const countQuery = (table, configure) => {
    let query = supabase.from(table).select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId);
    return configure ? configure(query) : query;
  };

  try {
    const results = await Promise.all([
      countQuery("nursing_staff"),
      countQuery("nursing_staff", query => query.eq("employment_status", "active")),
      countQuery("nursing_staff", query => query.in("onboarding_status", ["submitted", "under_review"])),
      countQuery("nursing_staff", query => query.eq("onboarding_status", "approved")),
      countQuery("staff_documents", query => query.neq("verification_status", "verified"))
    ]);

    const error = results.find(result => result.error)?.error;
    if (error) throw error;

    const metrics = [
      ["Total Staff Records", results[0].count ?? 0, "All nursing staff profiles"],
      ["Active Staff", results[1].count ?? 0, "Currently marked active"],
      ["Pending Profile Reviews", results[2].count ?? 0, "Submitted / under review"],
      ["Approved Profiles", results[3].count ?? 0, "HR-approved profiles"],
      ["Documents To Verify", results[4].count ?? 0, "Not yet marked verified"]
    ];

    metrics.forEach(([label, count, note]) => {
      const card = document.createElement("article");
      card.className = "dashboard-card";
      const title = document.createElement("span");
      title.textContent = label;
      const value = document.createElement("h3");
      value.textContent = String(count);
      const detail = document.createElement("p");
      detail.textContent = note;
      card.append(title, value, detail);
      grid.appendChild(card);
    });

    message.textContent = "Counts updated from this hospital's records.";
    message.className = "form-message success";
  } catch (error) {
    console.error("HR dashboard overview failed:", error);
    message.textContent = error.message || "Unable to load staff overview. Please refresh the dashboard.";
    message.className = "form-message error";
  }
}

// SUPER ADMIN: LIVE, READ-ONLY DASHBOARD SUMMARY FOR THE ASSIGNED HOSPITAL
async function loadSuperAdminDashboardSummary() {
  if (currentProfile?.role !== "super_admin" || !currentProfile.hospital_id) return;

  const grid = document.querySelector(".dashboard-cards");
  if (!grid) return;

  grid.replaceChildren();
  const hospitalId = currentProfile.hospital_id;
  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const [patientResult, staffResult, attendanceResult, pendingResult] = await Promise.all([
    supabase.from("patients").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
    supabase.from("nursing_staff").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
    supabase.from("staff_attendance")
      .select("nursing_staff_id, check_in_at, check_out_at, approval_status")
      .eq("hospital_id", hospitalId)
      .gte("check_in_at", start.toISOString())
      .lt("check_in_at", end.toISOString()),
    supabase.from("staff_attendance")
      .select("id", { count: "exact", head: true })
      .eq("hospital_id", hospitalId)
      .eq("approval_status", "pending")
      .not("check_out_at", "is", null)
  ]);

  const attendanceRows = attendanceResult.error ? [] : (attendanceResult.data || []);
  const present = new Set(attendanceRows.map(row => row.nursing_staff_id)).size;
  const working = attendanceRows.filter(row => !row.check_out_at).length;
  const pending = attendanceRows.filter(row => row.approval_status === "pending").length;
  const completed = attendanceRows.filter(row => Boolean(row.check_out_at)).length;

  const metrics = [
    ["Patient Records", patientResult.error ? "Restricted" : (patientResult.count ?? 0), patientResult.error ? "Database read access not enabled" : "Assigned hospital records"],
    ["Nursing Staff", staffResult.error ? "Unavailable" : (staffResult.count ?? 0), "Registered staff records"],
    ["Today's Present", attendanceResult.error ? "Unavailable" : present, "Unique staff with a check-in today"],
    ["Currently Working", attendanceResult.error ? "Unavailable" : working, "Today's open attendance records"],
    ["Pending Approval", pendingResult.error ? "Unavailable" : (pendingResult.count ?? 0), "Completed attendance requests awaiting review"],
    ["Completed Shifts", attendanceResult.error ? "Unavailable" : completed, "Today's checked-out records"]
  ];

  metrics.forEach(([label, value, note]) => {
    const card = document.createElement("article");
    card.className = "dashboard-card";
    const title = document.createElement("span");
    title.textContent = label;
    const number = document.createElement("h3");
    number.textContent = String(value);
    const description = document.createElement("p");
    description.textContent = note;
    card.append(title, number, description);
    grid.appendChild(card);
  });

  if (attendanceResult.error) {
    console.error("Super Admin attendance summary failed:", attendanceResult.error);
  }
}

// SUPER ADMIN: READ-ONLY VIEW OF THE SINGLE ASSIGNED HOSPITAL
async function loadSuperAdminHospitalOverview() {
  if (currentProfile?.role !== "super_admin" || !currentProfile.hospital_id) return;
  const hospitalCard = document.getElementById("super-admin-hospital-card");
  const cards = document.getElementById("super-admin-overview-cards");
  const message = document.getElementById("super-admin-overview-message");
  const breakdown = document.getElementById("super-admin-department-breakdown");
  if (!hospitalCard || !cards || !message || !breakdown) return;

  hospitalCard.textContent = "Loading assigned hospital...";
  message.textContent = "Loading live records...";
  cards.replaceChildren();
  breakdown.replaceChildren();

  try {
    const hospitalId = currentProfile.hospital_id;
    const [hospitalResult, patientResult, staffResult, departmentResult] = await Promise.all([
      supabase.from("hospitals").select("hospital_name, address, phone").eq("id", hospitalId).maybeSingle(),
      supabase.from("patients").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
      supabase.from("nursing_staff").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
      supabase.from("departments").select("id, name").eq("hospital_id", hospitalId).order("name")
    ]);

    if (hospitalResult.error) throw hospitalResult.error;
    if (staffResult.error) throw staffResult.error;
    if (departmentResult.error) throw departmentResult.error;

    const hospital = hospitalResult.data;
    const name = document.createElement("p");
    name.textContent = hospital?.hospital_name || "Assigned Hospital";
    name.style.fontWeight = "700";
    name.style.color = "#18385F";
    hospitalCard.replaceChildren(name);
    if (hospital?.address) {
      const address = document.createElement("p");
      address.textContent = hospital.address;
      hospitalCard.appendChild(address);
    }
    if (hospital?.phone) {
      const phone = document.createElement("p");
      phone.textContent = "Phone: " + hospital.phone;
      hospitalCard.appendChild(phone);
    }

    const metrics = [
      ["Patient Records", patientResult.error ? "Restricted" : (patientResult.count ?? 0), "Assigned hospital patient records"],
      ["Nursing Staff", staffResult.count ?? 0, "Registered nursing staff records"],
      ["Departments", departmentResult.data?.length ?? 0, "Registered departments"]
    ];
    metrics.forEach(([label, value, note]) => {
      const card = document.createElement("article");
      card.className = "dashboard-card";
      const title = document.createElement("span");
      title.textContent = label;
      const number = document.createElement("h3");
      number.textContent = String(value);
      const description = document.createElement("p");
      description.textContent = note;
      card.append(title, number, description);
      cards.appendChild(card);
    });

    const heading = document.createElement("h3");
    heading.textContent = "Department-wise Patient Records";
    heading.style.margin = "22px 0 12px";
    breakdown.appendChild(heading);

    const note = document.createElement("p");
    if (patientResult.error) {
      note.textContent = "Patient totals are restricted by the current database read policy. A Super Admin read-only policy is required.";
      message.textContent = "Hospital, staff and department data loaded. Patient totals are restricted.";
      message.className = "form-message info";
    } else {
      note.textContent = "Department-wise patient counts are not available yet: the current patients table has no department_id field linking a patient to a department.";
      message.textContent = "Assigned-hospital overview loaded. Department-wise patient counts need a patient-to-department data link.";
      message.className = "form-message info";
    }
    breakdown.appendChild(note);
  } catch (error) {
    console.error("Super Admin hospital overview failed:", error);
    hospitalCard.textContent = "Unable to load assigned hospital details.";
    message.textContent = error.message || "Unable to load the hospital overview.";
    message.className = "form-message error";
  }
}

function setupSuperAdminNavigation() {
  if (currentProfile?.role !== "super_admin") return;
  const nav = document.getElementById("main-sidebar-nav");
  const welcome = document.querySelector(".welcome-section");
  const mainSections = [
    welcome,
    document.querySelector(".dashboard-cards"),
    ...document.querySelectorAll(".dashboard-content"),
    document.getElementById("hospitals"),
    document.getElementById("hospital-overview")
  ].filter(Boolean);
  const showSection = (target) => {
    mainSections.forEach(section => { section.hidden = true; });
    const selected = target === "dashboard" ? null : document.getElementById(target);
    if (selected) selected.hidden = false;
    if (target === "dashboard" && welcome) {
      welcome.hidden = false;
      const summary = document.querySelector(".dashboard-cards");
      if (summary) summary.hidden = false;
    }
    nav?.querySelectorAll("a").forEach(link => {
      const hash = link.getAttribute("href")?.split("#")[1] || "";
      link.classList.toggle("active", target === "dashboard" ? (!hash && link.textContent.trim() === "Dashboard") : hash === target);
    });
    if (target === "hospitals" || target === "hospital-overview") loadSuperAdminHospitalOverview();
  };
  nav?.querySelectorAll("a").forEach(link => {
    const href = link.getAttribute("href") || "";
    if (href.startsWith("dashboard.html#")) {
      link.addEventListener("click", event => {
        event.preventDefault();
        const target = href.split("#")[1];
        history.replaceState(null, "", "#" + target);
        showSection(target);
      });
    } else if (href === "dashboard.html") {
      link.addEventListener("click", event => {
        event.preventDefault();
        history.replaceState(null, "", "dashboard.html");
        showSection("dashboard");
      });
    }
  });
  const initial = window.location.hash.slice(1);
  showSection(["hospitals","hospital-overview","reports","settings","account-management"].includes(initial) ? initial : "dashboard");
}



// NURSING SUPERINTENDENT: LIVE DASHBOARD OVERVIEW (READ FROM THIS HOSPITAL ONLY)
async function loadNsDashboardOverview() {
  const grid = document.getElementById("ns-overview-cards");
  const message = document.getElementById("ns-overview-message");
  if (currentProfile?.role !== "nursing_superintendent" || !currentProfile.hospital_id || !grid || !message) return;

  grid.replaceChildren();
  message.textContent = "Loading live nursing overview...";
  const hospitalId = currentProfile.hospital_id;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const [staffResult, departmentResult, wardResult, attendanceResult] = await Promise.all([
    supabase.from("nursing_staff").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
    supabase.from("departments").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
    supabase.from("wards").select("id", { count: "exact", head: true }).eq("hospital_id", hospitalId),
    supabase.from("staff_attendance").select("nursing_staff_id, check_out_at").eq("hospital_id", hospitalId).gte("check_in_at", start.toISOString()).lt("check_in_at", end.toISOString())
  ]);

  const attendanceRows = attendanceResult.error ? [] : (attendanceResult.data || []);
  const present = new Set(attendanceRows.map(row => row.nursing_staff_id).filter(Boolean)).size;
  const working = attendanceRows.filter(row => !row.check_out_at).length;
  const metrics = [
    ["Nursing Staff", staffResult.error ? "Unavailable" : (staffResult.count ?? 0), "Registered nursing staff records"],
    ["Departments", departmentResult.error ? "Unavailable" : (departmentResult.count ?? 0), "Registered nursing departments"],
    ["Wards", wardResult.error ? "Unavailable" : (wardResult.count ?? 0), "Registered nursing wards"],
    ["Today's Present", attendanceResult.error ? "Unavailable" : present, "Unique staff checked in today"],
    ["Currently Working", attendanceResult.error ? "Unavailable" : working, "Open attendance records today"]
  ];

  metrics.forEach(([label, value, note]) => {
    const card = document.createElement("article");
    card.className = "dashboard-card ns-overview-card";
    const title = document.createElement("span");
    title.textContent = label;
    const number = document.createElement("h3");
    number.textContent = String(value);
    const description = document.createElement("p");
    description.textContent = note;
    card.append(title, number, description);
    grid.appendChild(card);
  });

  const failures = [staffResult, departmentResult, wardResult, attendanceResult].filter(result => result.error).length;
  message.textContent = failures ? "Some live counts could not be loaded due to hospital data access or query restrictions. Unavailable values are shown above." : "Overview updated from live hospital records.";
  message.className = failures ? "form-message info" : "form-message success";
}

// ROLE-SPECIFIC DASHBOARD MENU AND HOME VIEW
function configureRoleDashboard(role) {
  const nav = document.getElementById("main-sidebar-nav");
  if (!nav) return;

  if (String(role || "").trim().toLowerCase() === "super_admin") {
    const menuItems = [
      ["Dashboard", "dashboard.html", "dashboard"],
      ["Hospitals", "dashboard.html#hospitals", "hospitals"],
      ["Hospital Overview", "dashboard.html#hospital-overview", "hospital-overview"],
      ["Reports", "dashboard.html#reports", "reports"],
      ["Settings", "dashboard.html#settings", "settings"],
      ["User Account Management", "dashboard.html#account-management", "account-management"],
      ["Patients", "patients.html", "patients"],
      ["Nursing Staff", "nursing_staff.html", "nursing_staff"],
      ["Attendance", "attendance.html", "attendance"]
    ];
    nav.replaceChildren();
    const current = window.location.pathname.split("/").pop() || "dashboard.html";
    menuItems.forEach(([label, href, key]) => {
      const link = document.createElement("a");
      link.textContent = label;
      link.href = href;
      const active = (key === "dashboard" && current === "dashboard.html" && !window.location.hash) ||
        (key === "account-management" && window.location.hash === "#account-management") ||
        (key === "reports" && window.location.hash === "#reports") ||
        (key === "settings" && window.location.hash === "#settings") ||
        current === key + ".html";
      if (active) link.classList.add("active");
      nav.appendChild(link);
    });
    const welcome = document.querySelector(".welcome-section");
    if (welcome) {
      const heading = welcome.querySelector("h2");
      const description = welcome.querySelector("p");
      if (heading) heading.textContent = "Super Admin Dashboard";
      if (description) description.textContent = "View operations for the hospital assigned to your account.";
    }
  }

  if (String(role || "").trim().toLowerCase() === "nursing_superintendent") {
    const menuItems = [
      ["Dashboard", "dashboard.html", "dashboard"],
      ["Nursing Staff", "nursing_staff.html", "nursing_staff"],
      ["Patients", "patients.html", "patients"],
      ["Departments & Wards", "nursing-department.html", "nursing-department"],
      ["Attendance", "attendance.html", "attendance"],
      ["Duty Roster", "duty_roster.html", "duty_roster"],
      ["Leave & Other Work", "dashboard.html#leave-other-work", "leave-other-work"],
      ["Nursing Handover", "nursing-handover.html", "nursing-handover"],
      ["User Account Management", "dashboard.html#account-management", "account-management"],
      ["Reports", "dashboard.html#reports", "reports"],
      ["Profile / Settings", "dashboard.html#settings", "settings"]
    ];

    // NS sees only the three agreed dashboard sections; other roles remain unchanged.
    document.querySelector(".welcome-section")?.removeAttribute("hidden");
    document.querySelector(".dashboard-cards")?.setAttribute("hidden", "");
    document.querySelectorAll(".dashboard-main > .dashboard-content").forEach(section => {
      if (section.id !== "account-management") section.hidden = true;
    });
    ["ns-dashboard-overview", "ns-nursing-operations", "ns-pending-actions"].forEach(id => {
      const section = document.getElementById(id);
      if (section) section.hidden = false;
    });
    const pageHeading = document.querySelector(".dashboard-header h1");
    const pageSubtitle = document.querySelector(".dashboard-header p");
    if (pageHeading) pageHeading.textContent = "Nursing Superintendent Dashboard";
    if (pageSubtitle) pageSubtitle.textContent = "Nursing operations and management";

    nav.replaceChildren();
    const current = window.location.pathname.split("/").pop() || "dashboard.html";
    const currentHash = window.location.hash;

    menuItems.forEach(([label, href, key]) => {
      const link = document.createElement("a");
      link.textContent = label;
      link.href = href;

      const active = (key === "dashboard" && current === "dashboard.html" && !currentHash) ||
        (key === "leave-other-work" && currentHash === "#leave-other-work") ||
        (key === "reports" && currentHash === "#reports") ||
        (key === "settings" && currentHash === "#settings") ||
        current === key + ".html" ||
        (key === "nursing-department" && current === "nursing-department.html") ||
        (key === "duty_roster" && current === "duty_roster.html") ||
        (key === "nursing-handover" && current === "nursing-handover.html");

      if (active) link.classList.add("active");
      nav.appendChild(link);
    });
  }

  if (String(role || "").trim().toLowerCase() === "hr_manager") {
    const menuItems = [
      ["Dashboard", "dashboard.html", "dashboard"],
      ["Staff Profile Verification", "dashboard.html#staff-profile-review", "staff-profile-review"],
      ["Staff Management", "nursing_staff.html", "nursing_staff"],
      ["Attendance", "attendance.html", "attendance"]
    ];
    const staffModuleTitle = document.querySelector('.dashboard-module-card[href="nursing_staff.html"] h3');
    if (staffModuleTitle) staffModuleTitle.textContent = "Staff Management";
    const staffModuleDescription = document.querySelector('.dashboard-module-card[href="nursing_staff.html"] p');
    if (staffModuleDescription) staffModuleDescription.textContent = "Manage nursing employee onboarding and document verification.";
    nav.replaceChildren();
    menuItems.forEach(([label, href, key]) => {
      const link = document.createElement("a");
      link.textContent = label;
      link.href = href;
      const current = window.location.pathname.split("/").pop() || "dashboard.html";
      const active = (key === "dashboard" && current === "dashboard.html" && !window.location.hash) ||
        (key === "staff-profile-review" && current === "dashboard.html" && window.location.hash === "#staff-profile-review") ||
        current === key + ".html";
      if (active) link.classList.add("active");
      nav.appendChild(link);
    });

    ["roster", "reports", "settings", "account-management"].forEach(sectionId => {
      const section = document.getElementById(sectionId);
      if (section) section.hidden = true;
    });
    const summary = document.querySelector(".dashboard-cards");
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
    const welcome = document.querySelector(".welcome-section");
    if (welcome) {
      const heading = welcome.querySelector("h2");
      const description = welcome.querySelector("p");
      if (heading) heading.textContent = "HR Dashboard";
      if (description) description.textContent =
        "Manage nursing staff records, review submitted profiles and verify required documents.";
    }
  }
}

// KEEP THE NURSING SUPERINTENDENT HOME DASHBOARD CLEAN.
// Account Management remains available from its sidebar link, but is not appended to the home view.
function setupNsDashboardVisibility() {
  const welcome = document.querySelector(".welcome-section");
  const overview = document.getElementById("ns-dashboard-overview");
  const pending = document.getElementById("ns-pending-actions");
  const account = document.getElementById("account-management");
  const overviewGrid = document.getElementById("ns-overview-cards");

  document.querySelectorAll(".dashboard-main .dashboard-cards").forEach(grid => {
    if (grid !== overviewGrid) grid.hidden = true;
  });
  if (overviewGrid) overviewGrid.hidden = false;

  const showHome = () => {
    if (welcome) welcome.hidden = false;
    if (account) account.hidden = true;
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
    if (account) account.hidden = false;
    account?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const accountLink = document.querySelector('#main-sidebar-nav a[href="dashboard.html#account-management"]');
  const dashboardLink = document.querySelector('#main-sidebar-nav a[href="dashboard.html"]');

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
  else showHome();
}

// ROLE-BASED ACCOUNT MANAGEMENT
function configureAccountManagement(role) {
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
    loadHospitalAdminAccounts();
  }

  if (role === "hospital_admin") {
    superintendentForm.hidden = false;
    supervisorRequestsPanel.hidden = false;

    createNsInvitationPanel();

    loadSupervisorRequests();
    loadNsInvitations();
  }

  if (role === "nursing_superintendent") {
    supervisorRequestForm.hidden = false;
    createInchargeWardAssignmentPanel();
    loadInchargeWardAssignmentOptions();
  }
}

// NURSING SUPERINTENDENT: ASSIGN MULTIPLE WARDS TO A WARD INCHARGE
function createInchargeWardAssignmentPanel() {
  if (inchargeWardAssignmentPanel) return;

  inchargeWardAssignmentPanel = document.createElement("section");
  inchargeWardAssignmentPanel.className = "account-form";

  const heading = document.createElement("h3");
  heading.textContent = "Ward Incharge Ward / Unit Assignments";

  const description = document.createElement("p");
  description.textContent = "Select a Ward Incharge and assign one or more active Wards / Units. The Incharge can manage duty rosters only for these assigned areas.";

  const assigneeLabel = document.createElement("label");
  assigneeLabel.textContent = "Ward Incharge";
  assigneeLabel.htmlFor = "incharge-ward-assignee";

  inchargeWardAssignee = document.createElement("select");
  inchargeWardAssignee.id = "incharge-ward-assignee";
  inchargeWardAssignee.required = true;
  inchargeWardAssignee.addEventListener("change", loadSelectedInchargeWardAssignments);

  const wardsHeading = document.createElement("h4");
  wardsHeading.textContent = "Assigned Wards / Units";

  inchargeWardOptions = document.createElement("div");
  inchargeWardOptions.className = "incharge-ward-options";

  inchargeWardAssignmentMessage = document.createElement("p");
  inchargeWardAssignmentMessage.className = "form-message";
  inchargeWardAssignmentMessage.setAttribute("role", "status");
  inchargeWardAssignmentMessage.setAttribute("aria-live", "polite");

  const saveButton = document.createElement("button");
  saveButton.type = "button";
  saveButton.textContent = "Save Ward Assignments";
  saveButton.addEventListener("click", saveInchargeWardAssignments);

  inchargeWardAssignmentPanel.append(
    heading,
    description,
    assigneeLabel,
    inchargeWardAssignee,
    wardsHeading,
    inchargeWardOptions,
    saveButton,
    inchargeWardAssignmentMessage
  );

  accountSection.appendChild(inchargeWardAssignmentPanel);
}

async function loadInchargeWardAssignmentOptions() {
  if (currentProfile?.role !== "nursing_superintendent" || !inchargeWardAssignee) return;

  showMessage(inchargeWardAssignmentMessage, "Loading Ward Incharge accounts and active Wards...");
  inchargeWardAssignee.disabled = true;

  try {
    const [profilesResult, wardsResult] = await Promise.all([
      supabase.from("profiles")
        .select("id, full_name, email")
        .eq("hospital_id", currentProfile.hospital_id)
        .eq("role", "ward_incharge")
        .eq("is_active", true)
        .order("full_name"),
      supabase.from("wards")
        .select("id, ward_name, department_id")
        .eq("hospital_id", currentProfile.hospital_id)
        .eq("is_active", true)
        .order("ward_name")
    ]);

    if (profilesResult.error) throw profilesResult.error;
    if (wardsResult.error) throw wardsResult.error;

    inchargeWardProfiles = profilesResult.data || [];
    inchargeWardList = wardsResult.data || [];

    inchargeWardAssignee.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Select Ward Incharge";
    inchargeWardAssignee.appendChild(placeholder);

    inchargeWardProfiles.forEach(person => {
      const option = document.createElement("option");
      option.value = person.id;
      option.textContent = person.full_name || person.email || "Ward Incharge";
      inchargeWardAssignee.appendChild(option);
    });

    inchargeWardAssignee.disabled = false;

    if (!inchargeWardProfiles.length) {
      inchargeWardOptions.replaceChildren();
      showMessage(inchargeWardAssignmentMessage, "No active Ward Incharge account found in this hospital.", "info");
      return;
    }

    if (!inchargeWardList.length) {
      inchargeWardOptions.replaceChildren();
      showMessage(inchargeWardAssignmentMessage, "No active Ward / Unit found. Add a Ward / Unit first.", "info");
      return;
    }

    await loadSelectedInchargeWardAssignments();

  } catch (error) {
    console.error("Loading Ward Incharge assignments failed:", error);
    showMessage(inchargeWardAssignmentMessage, error.message || "Unable to load Ward Incharge assignments.", "error");
    inchargeWardAssignee.disabled = false;
  }
}

async function loadSelectedInchargeWardAssignments() {
  if (!inchargeWardAssignee?.value || !inchargeWardOptions) {
    inchargeWardOptions?.replaceChildren();
    return;
  }

  inchargeWardOptions.replaceChildren();
  showMessage(inchargeWardAssignmentMessage, "Loading current assignments...");

  try {
    const { data, error } = await supabase
      .from("nursing_incharge_ward_assignments")
      .select("ward_id, is_active")
      .eq("hospital_id", currentProfile.hospital_id)
      .eq("nursing_incharge_id", inchargeWardAssignee.value);

    if (error) throw error;

    const activeWardIds = new Set((data || [])
      .filter(item => item.is_active)
      .map(item => item.ward_id));

    inchargeWardList.forEach(ward => {
      const label = document.createElement("label");
      label.className = "incharge-ward-option";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = ward.id;
      checkbox.checked = activeWardIds.has(ward.id);

      const name = document.createElement("span");
      name.textContent = ward.ward_name;

      label.append(checkbox, name);
      inchargeWardOptions.appendChild(label);
    });

    showMessage(inchargeWardAssignmentMessage, String(activeWardIds.size) + " Ward / Unit assignment(s) currently active.", "info");

  } catch (error) {
    console.error("Loading selected Ward Incharge assignments failed:", error);
    showMessage(inchargeWardAssignmentMessage, error.message || "Unable to load current assignments.", "error");
  }
}

async function saveInchargeWardAssignments() {
  if (currentProfile?.role !== "nursing_superintendent" || !inchargeWardAssignee?.value) {
    showMessage(inchargeWardAssignmentMessage, "Select a Ward Incharge first.", "error");
    return;
  }

  const saveButton = inchargeWardAssignmentPanel.querySelector("button");
  const selectedWardIds = [...inchargeWardOptions.querySelectorAll('input[type="checkbox"]:checked')]
    .map(input => input.value);

  saveButton.disabled = true;
  showMessage(inchargeWardAssignmentMessage, "Saving Ward assignments...");

  try {
    const inchargeId = inchargeWardAssignee.value;
    const { data: existing, error: existingError } = await supabase
      .from("nursing_incharge_ward_assignments")
      .select("ward_id")
      .eq("hospital_id", currentProfile.hospital_id)
      .eq("nursing_incharge_id", inchargeId);

    if (existingError) throw existingError;

    if (selectedWardIds.length) {
      const { error } = await supabase
        .from("nursing_incharge_ward_assignments")
        .upsert(
          selectedWardIds.map(wardId => ({
            hospital_id: currentProfile.hospital_id,
            nursing_incharge_id: inchargeId,
            ward_id: wardId,
            assigned_by: currentProfile.id,
            is_active: true
          })),
          { onConflict: "hospital_id,nursing_incharge_id,ward_id" }
        );

      if (error) throw error;
    }

    const removedWardIds = (existing || [])
      .map(item => item.ward_id)
      .filter(wardId => !selectedWardIds.includes(wardId));

    if (removedWardIds.length) {
      const { error } = await supabase
        .from("nursing_incharge_ward_assignments")
        .update({ is_active: false })
        .eq("hospital_id", currentProfile.hospital_id)
        .eq("nursing_incharge_id", inchargeId)
        .in("ward_id", removedWardIds);

      if (error) throw error;
    }

    showMessage(inchargeWardAssignmentMessage, "Saved successfully. " + selectedWardIds.length + " Ward / Unit(s) assigned.", "success");
    await loadSelectedInchargeWardAssignments();

  } catch (error) {
    console.error("Saving Ward Incharge assignments failed:", error);
    showMessage(inchargeWardAssignmentMessage, error.message || "Unable to save Ward assignments.", "error");
  } finally {
    saveButton.disabled = false;
  }
}

// CREATE INVITATION PANEL WITHOUT CHANGING HTML
function createNsInvitationPanel() {
  if (nsInvitationPanel) return;

  nsInvitationPanel = document.createElement("div");
  nsInvitationPanel.className = "account-form";

  const heading = document.createElement("h3");
  heading.textContent = "Existing Nursing Superintendent Invitations";

  const description = document.createElement("p");
  description.textContent =
    "Check existing invitations and retry email delivery without creating a duplicate invitation.";

  nsInvitationMessage = document.createElement("p");
  nsInvitationMessage.className = "form-message";
  nsInvitationMessage.setAttribute("aria-live", "polite");

  nsInvitationList = document.createElement("div");

  const refreshButton = document.createElement("button");
  refreshButton.type = "button";
  refreshButton.className = "secondary-button";
  refreshButton.textContent = "Refresh Invitations";

  refreshButton.addEventListener("click", loadNsInvitations);

  nsInvitationPanel.append(
    heading,
    description,
    refreshButton,
    nsInvitationMessage,
    nsInvitationList
  );

  supervisorRequestsPanel.parentNode.insertBefore(
    nsInvitationPanel,
    supervisorRequestsPanel
  );
}

// LOAD EXISTING NURSING SUPERINTENDENT INVITATIONS
async function loadNsInvitations() {
  if (currentProfile?.role !== "hospital_admin") return;
  if (!nsInvitationList) return;

  nsInvitationList.replaceChildren();
  showMessage(nsInvitationMessage, "Loading invitations...");

  try {
    const { data, error } = await supabase
      .from("user_invitations")
      .select("id, full_name, email, status, expires_at, created_at")
      .eq("hospital_id", currentProfile.hospital_id)
      .eq("role", "nursing_superintendent")
      .eq("status", "invited")
      .order("created_at", { ascending: false })
      .limit(10);

    if (error) throw error;

    if (!data || data.length === 0) {
      showMessage(
        nsInvitationMessage,
        "No active Nursing Superintendent invitations."
      );
      return;
    }

    showMessage(
      nsInvitationMessage,
      `${data.length} active invitation(s).`
    );

    data.forEach((invitation) => {
      const card = document.createElement("article");
      card.className = "supervisor-request-card";

      const heading = document.createElement("h4");
      heading.textContent = invitation.full_name || "Nursing Superintendent";

      const email = document.createElement("p");
      email.textContent = `Email: ${invitation.email || "—"}`;

      const expiry = document.createElement("p");
      expiry.textContent = invitation.expires_at
        ? `Expires: ${new Date(invitation.expires_at).toLocaleString()}`
        : "Expiry information unavailable";

      const status = document.createElement("p");
      status.textContent = `Invitation status: ${invitation.status}`;

      const retryButton = document.createElement("button");
      retryButton.type = "button";
      retryButton.textContent = "Retry Invitation Email";

      retryButton.addEventListener("click", async () => {
        retryButton.disabled = true;
        retryButton.textContent = "Retrying email...";

        try {
          const result = await invokeFunction(
            "retry-invitation-email",
            { invitation_id: invitation.id }
          );

          const delivery = result.result || {};

          if (delivery.sent > 0) {
            showMessage(
              nsInvitationMessage,
              "Invitation email sent successfully.",
              "success"
            );

            await loadNsInvitations();
            return;
          }

          if (delivery.failed > 0) {
            throw new Error(
              "Email delivery failed. Please check server delivery logs."
            );
          }

          throw new Error(
            "Email was not sent. The invitation remains unchanged."
          );

        } catch (error) {
          console.error("Invitation email retry failed:", error);

          showMessage(
            nsInvitationMessage,
            error.message || "Email retry failed.",
            "error"
          );

          retryButton.disabled = false;
          retryButton.textContent = "Retry Invitation Email";
        }
      });

      card.append(heading, email, expiry, status, retryButton);
      nsInvitationList.appendChild(card);
    });

  } catch (error) {
    console.error("Loading invitations failed:", error);

    showMessage(
      nsInvitationMessage,
      error.message || "Could not load invitations.",
      "error"
    );
  }
}

// ------------------------------
// STAFF NURSE ONBOARDING
// ------------------------------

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

    // FETCH ONLY THE LOGGED-IN STAFF NURSE'S LINKED RECORD
    const { data: staff, error: staffError } = await supabase
      .from("nursing_staff")
      .select(`
        id,
        employee_id,
        temp_employee_id,
        permanent_employee_id,
        onboarding_status,
        profile_submitted_at,
        approved_at,
        rejection_reason
      `)
      .eq("user_id", currentProfile.id)
      .eq("hospital_id", currentProfile.hospital_id)
      .maybeSingle();

    if (staffError) throw staffError;

    if (!staff) {
      throw new Error(
        "Your nursing staff record is not linked to this account yet. Please contact HR."
      );
    }

    // FETCH DOCUMENTS LINKED TO THIS STAFF RECORD ONLY
    const { data: documents, error: documentError } = await supabase
      .from("staff_documents")
      .select(`
        id,
        document_type,
        file_name,
        verification_status,
        uploaded_at,
        reviewed_at,
        review_remarks
      `)
      .eq("staff_id", staff.id)
      .eq("hospital_id", currentProfile.hospital_id)
      .order("uploaded_at", { ascending: false });

    if (documentError) throw documentError;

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

function configureStaffProfileReview(role) {
  const canReview = ["hr_manager", "hospital_admin"].includes(role);
  if (staffProfileReviewNav) staffProfileReviewNav.hidden = !canReview;
  if (staffProfileReviewPanel) staffProfileReviewPanel.hidden = !canReview;
  if (canReview) loadPendingStaffProfiles();
}

function appendProfileField(parent, label, value) {
  const item = document.createElement("p");
  const strong = document.createElement("strong");
  strong.textContent = `${label}: `;
  item.append(strong, document.createTextNode(value || "—"));
  parent.appendChild(item);
}

function createProfileReviewButton(label, className, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.addEventListener("click", handler);
  return button;
}

async function loadPendingStaffProfiles() {
  if (!["hr_manager", "hospital_admin"].includes(currentProfile?.role)) return;
  if (!pendingStaffProfilesList || !staffProfileReviewMessage) return;

  pendingStaffProfilesList.replaceChildren();
  showMessage(staffProfileReviewMessage, "Loading submitted profiles...", "info");

  try {
    const { data: staff, error } = await supabase
      .from("nursing_staff")
      .select(`
        id, employee_id, temp_employee_id, permanent_employee_id,
        full_name, date_of_birth, gender, mobile_number, email, address,
        qualification, registration_number, registration_authority,
        registration_expiry_date, blood_group, experience_years,
        emergency_contact_name, emergency_contact_number,
        emergency_contact_relationship, onboarding_status, profile_submitted_at
      `)
      .eq("hospital_id", currentProfile.hospital_id)
      .in("onboarding_status", ["submitted", "under_review"])
      .order("profile_submitted_at", { ascending: true })
      .limit(200);

    if (error) throw error;

    if (!staff?.length) {
      showMessage(staffProfileReviewMessage, "No pending staff profiles.", "success");
      pendingStaffProfilesList.replaceChildren();
      return;
    }

    const staffIds = staff.map((record) => record.id);
    const { data: documents, error: documentsError } = await supabase
      .from("staff_documents")
      .select("id, staff_id, document_type, file_name, file_path, verification_status, uploaded_at")
      .eq("hospital_id", currentProfile.hospital_id)
      .in("staff_id", staffIds)
      .order("uploaded_at", { ascending: false });

    if (documentsError) throw documentsError;

    pendingStaffProfilesList.replaceChildren();
    showMessage(
      staffProfileReviewMessage,
      `${staff.length} profile(s) awaiting review.`,
      "info"
    );

    staff.forEach((record) => {
      const card = document.createElement("article");
      card.className = "staff-profile-review-card";

      const heading = document.createElement("h3");
      heading.textContent = record.full_name || "Staff Nurse";
      card.appendChild(heading);

      const submitted = record.profile_submitted_at
        ? new Date(record.profile_submitted_at).toLocaleString()
        : "—";
      appendProfileField(card, "Employee ID",
        record.permanent_employee_id || record.employee_id || record.temp_employee_id);
      appendProfileField(card, "Submitted", submitted);
      appendProfileField(card, "Date of Birth", record.date_of_birth);
      appendProfileField(card, "Gender", record.gender);
      appendProfileField(card, "Mobile", record.mobile_number);
      appendProfileField(card, "Email", record.email);
      appendProfileField(card, "Address", record.address);
      appendProfileField(card, "Qualification", record.qualification);
      appendProfileField(card, "Nursing Registration", record.registration_number);
      appendProfileField(card, "Registration Authority", record.registration_authority);
      appendProfileField(card, "Registration Expiry", record.registration_expiry_date);
      appendProfileField(card, "Blood Group", record.blood_group);
      appendProfileField(card, "Experience (Years)", record.experience_years);
      appendProfileField(card, "Emergency Contact",
        [record.emergency_contact_name, record.emergency_contact_number,
         record.emergency_contact_relationship].filter(Boolean).join(" · "));

      const docsHeading = document.createElement("h4");
      docsHeading.textContent = "Uploaded Documents";
      card.appendChild(docsHeading);

      const staffDocs = (documents || []).filter((doc) => doc.staff_id === record.id);
      if (!staffDocs.length) {
        const noDocs = document.createElement("p");
        noDocs.textContent = "No documents uploaded.";
        card.appendChild(noDocs);
      } else {
        const docList = document.createElement("ul");
        staffDocs.forEach((doc) => {
          const item = document.createElement("li");
          const link = document.createElement("a");
          link.href = "#";
          link.textContent = `${formatOnboardingLabel(doc.document_type)} — ${doc.file_name || "Open file"} (${formatOnboardingLabel(doc.verification_status)})`;
          link.addEventListener("click", async (event) => {
            event.preventDefault();
            try {
              const { data, error: signedUrlError } = await supabase.storage
                .from("staff-documents")
                .createSignedUrl(doc.file_path, 300);
              if (signedUrlError) throw signedUrlError;
              if (!data?.signedUrl) throw new Error("Document preview unavailable.");
              window.open(data.signedUrl, "_blank", "noopener,noreferrer");
            } catch (previewError) {
              showMessage(staffProfileReviewMessage,
                previewError.message || "Unable to open document.", "error");
            }
          });
          item.appendChild(link);
          docList.appendChild(item);
        });
        card.appendChild(docList);
      }

      const remarks = document.createElement("textarea");
      remarks.className = "staff-profile-review-remarks";
      remarks.rows = 3;
      remarks.maxLength = 1000;
      remarks.placeholder = "Correction remarks (required only when requesting correction)";
      card.appendChild(remarks);

      const actions = document.createElement("div");
      actions.className = "staff-profile-review-actions";

      const approveButton = createProfileReviewButton(
        "Approve Profile",
        "profile-approve-button",
        () => reviewStaffProfile(record.id, "approved", remarks, actions)
      );
      const correctionButton = createProfileReviewButton(
        "Request Correction",
        "profile-correction-button",
        () => reviewStaffProfile(record.id, "correction_required", remarks, actions)
      );

      actions.append(approveButton, correctionButton);
      card.appendChild(actions);
      pendingStaffProfilesList.appendChild(card);
    });
  } catch (error) {
    console.error("Pending staff profile load failed:", error);
    showMessage(
      staffProfileReviewMessage,
      error.message || "Unable to load pending staff profiles.",
      "error"
    );
  }
}

async function reviewStaffProfile(staffId, decision, remarksInput, actions) {
  if (!["hr_manager", "hospital_admin"].includes(currentProfile?.role)) {
    showMessage(staffProfileReviewMessage, "You are not authorized to review profiles.", "error");
    return;
  }

  const remarks = remarksInput.value.trim();
  if (decision === "correction_required" && !remarks) {
    showMessage(staffProfileReviewMessage, "Enter correction remarks before submitting.", "error");
    remarksInput.focus();
    return;
  }

  const buttons = actions.querySelectorAll("button");
  buttons.forEach((button) => button.disabled = true);

  try {
    await invokeFunction("hr-review-staff-profile", {
      staff_id: staffId,
      decision,
      remarks
    });

    showMessage(
      staffProfileReviewMessage,
      decision === "approved" ? "Staff profile approved." : "Correction request sent.",
      "success"
    );
    await loadPendingStaffProfiles();
  } catch (error) {
    console.error("Staff profile review failed:", error);
    showMessage(
      staffProfileReviewMessage,
      error.message || "Unable to save profile review.",
      "error"
    );
    buttons.forEach((button) => button.disabled = false);
  }
}

refreshStaffProfilesButton?.addEventListener("click", async () => {
  refreshStaffProfilesButton.disabled = true;
  refreshStaffProfilesButton.textContent = "Refreshing...";
  try {
    await loadPendingStaffProfiles();
  } finally {
    refreshStaffProfilesButton.disabled = false;
    refreshStaffProfilesButton.textContent = "Refresh";
  }
});

// ------------------------------
// EXISTING ACCOUNT WORKFLOWS
// ------------------------------

// SUPER ADMIN: DIRECT CREATE HOSPITAL ADMIN
hospitalAdminForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (currentProfile?.role !== "super_admin") return;

  showMessage(accountMessage, "");
  setFormLoading(hospitalAdminForm, true, "Creating account...");

  try {
    const fullName = document.getElementById("ha-full-name").value.trim();
    const email = document.getElementById("ha-email").value.trim();
    const password = document.getElementById("ha-password").value;

    const result = await invokeFunction(
      "super-admin-manage-hospital-admin",
      {
        action: "create",
        full_name: fullName,
        email,
        temporary_password: password
      }
    );

    showMessage(
      accountMessage,
      result.message || "Hospital Admin account created successfully.",
      "success"
    );

    hospitalAdminForm.reset();

  } catch (error) {
    console.error("Hospital Admin creation error:", error);
    showMessage(accountMessage, error.message, "error");
  } finally {
    setFormLoading(hospitalAdminForm, false);
  }
});

// SUPER ADMIN: LIST AND MANAGE HOSPITAL ADMIN ACCOUNTS (ASSIGNED HOSPITAL ONLY)
async function loadHospitalAdminAccounts() {
  if (currentProfile?.role !== "super_admin") return;
  const list = document.getElementById("hospital-admin-accounts-list");
  const message = document.getElementById("hospital-admin-accounts-message");
  if (!list || !message) return;
  list.textContent = "Loading Hospital Admin accounts...";
  try {
    const result = await invokeFunction("super-admin-manage-hospital-admin", { action: "list" });
    list.replaceChildren();
    const accounts = result.accounts || [];
    if (!accounts.length) {
      list.textContent = "No Hospital Admin accounts found for this assigned hospital.";
    } else {
      accounts.forEach(account => {
        const card = document.createElement("article");
        card.className = "account-form";
        const heading = document.createElement("h4");
        heading.textContent = account.full_name || "Hospital Admin";
        const details = document.createElement("p");
        details.textContent = account.email + " · " + (account.is_active ? "Active" : "Inactive");
        card.append(heading, details);
        if (account.is_active) {
          const emailForm = document.createElement("form");
          emailForm.className = "account-form";
          const emailLabel = document.createElement("label");
          emailLabel.textContent = "Update email";
          const emailInput = document.createElement("input");
          emailInput.type = "email"; emailInput.required = true; emailInput.maxLength = 254;
          emailInput.value = account.email || "";
          const emailButton = document.createElement("button");
          emailButton.type = "submit"; emailButton.textContent = "Update Email";
          emailForm.append(emailLabel, emailInput, emailButton);
          emailForm.addEventListener("submit", async event => {
            event.preventDefault();
            emailButton.disabled = true;
            try {
              await invokeFunction("super-admin-manage-hospital-admin", { action: "set_email", target_user_id: account.id, email: emailInput.value.trim() });
              showMessage(message, "Hospital Admin email updated.", "success");
              await loadHospitalAdminAccounts();
            } catch (error) { showMessage(message, error.message, "error"); }
            finally { emailButton.disabled = false; }
          });
          const passwordForm = document.createElement("form");
          passwordForm.className = "account-form";
          const passwordLabel = document.createElement("label");
          passwordLabel.textContent = "Set new password";
          const passwordInput = document.createElement("input");
          passwordInput.type = "password"; passwordInput.minLength = 10; passwordInput.maxLength = 128; passwordInput.required = true; passwordInput.autocomplete = "new-password";
          const passwordButton = document.createElement("button");
          passwordButton.type = "submit"; passwordButton.textContent = "Reset Password";
          passwordForm.append(passwordLabel, passwordInput, passwordButton);
          passwordForm.addEventListener("submit", async event => {
            event.preventDefault();
            if (!window.confirm("Reset this Hospital Admin's password?")) return;
            passwordButton.disabled = true;
            try {
              await invokeFunction("super-admin-manage-hospital-admin", { action: "reset_password", target_user_id: account.id, new_password: passwordInput.value });
              passwordForm.reset();
              showMessage(message, "Hospital Admin password reset successfully.", "success");
            } catch (error) { showMessage(message, error.message, "error"); }
            finally { passwordButton.disabled = false; }
          });
          const deactivateButton = document.createElement("button");
          deactivateButton.type = "button"; deactivateButton.className = "danger-button"; deactivateButton.textContent = "Deactivate Account";
          deactivateButton.addEventListener("click", async () => {
            if (!window.confirm("Deactivate this Hospital Admin account? The account will no longer be able to sign in.")) return;
            deactivateButton.disabled = true;
            try {
              await invokeFunction("super-admin-manage-hospital-admin", { action: "deactivate", target_user_id: account.id });
              showMessage(message, "Hospital Admin account deactivated.", "success");
              await loadHospitalAdminAccounts();
            } catch (error) { showMessage(message, error.message, "error"); deactivateButton.disabled = false; }
          });
          card.append(emailForm, passwordForm, deactivateButton);
        }
        list.appendChild(card);
      });
    }
    message.textContent = "Only Hospital Admin accounts belonging to your assigned hospital are shown.";
    message.className = "form-message info";
  } catch (error) {
    list.textContent = "Unable to load Hospital Admin accounts.";
    showMessage(message, error.message, "error");
  }
}

// HOSPITAL ADMIN: INVITE NURSING SUPERINTENDENT
superintendentForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (currentProfile?.role !== "hospital_admin") return;

  showMessage(accountMessage, "");
  setFormLoading(superintendentForm, true, "Sending invitation...");

  try {
    const fullName = document.getElementById("ns-full-name").value.trim();
    const email = document.getElementById("ns-email").value.trim();

    const result = await invokeFunction("provision-hospital-role", {
      full_name: fullName,
      email,
      target_role: "nursing_superintendent",
      verification_reference: ""
    });

    showMessage(
      accountMessage,
      result.message || "Nursing Superintendent invitation process completed.",
      "success"
    );

    superintendentForm.reset();
    await loadNsInvitations();

  } catch (error) {
    console.error("Nursing Superintendent invitation error:", error);
    showMessage(accountMessage, error.message, "error");
  } finally {
    setFormLoading(superintendentForm, false);
  }
});

// NURSING SUPERINTENDENT: REQUEST SUPERVISOR ACCOUNT
supervisorRequestForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (currentProfile?.role !== "nursing_superintendent") return;

  showMessage(accountMessage, "");
  setFormLoading(supervisorRequestForm, true, "Submitting request...");

  try {
    const body = {
      full_name: document.getElementById("sr-full-name").value.trim(),
      email: document.getElementById("sr-email").value.trim(),
      mobile: document.getElementById("sr-mobile").value.trim(),
      department_id: document.getElementById("sr-department").value.trim(),
      request_reason: document.getElementById("sr-reason").value.trim()
    };

    const result = await invokeFunction("ns-request-supervisor", body);

    showMessage(
      accountMessage,
      result.message || "Supervisor account request submitted successfully.",
      "success"
    );

    supervisorRequestForm.reset();

  } catch (error) {
    console.error("Supervisor request error:", error);
    showMessage(accountMessage, error.message, "error");
  } finally {
    setFormLoading(supervisorRequestForm, false);
  }
});

// HOSPITAL ADMIN: LOAD PENDING SUPERVISOR REQUESTS
async function loadSupervisorRequests() {
  if (currentProfile?.role !== "hospital_admin") return;

  requestsList.replaceChildren();
  showMessage(requestsMessage, "Loading pending requests...");

  try {
    const { data, error } = await supabase
      .from("nursing_role_requests")
      .select("id, full_name, email, mobile, department_id, request_reason, status, created_at")
      .eq("hospital_id", currentProfile.hospital_id)
      .eq("status", "pending")
      .order("created_at", { ascending: true });

    if (error) throw error;

    if (!data || data.length === 0) {
      showMessage(requestsMessage, "No pending supervisor requests.");
      return;
    }

    showMessage(
      requestsMessage,
      `${data.length} pending request(s).`,
      "success"
    );

    data.forEach((request) => {
      const card = document.createElement("article");
      card.className = "supervisor-request-card";

      const heading = document.createElement("h4");
      heading.textContent = request.full_name || "Unnamed applicant";

      const details = document.createElement("p");
      details.textContent =
        `Email: ${request.email || "—"} | Mobile: ${request.mobile || "—"}`;

      const department = document.createElement("p");
      department.textContent =
        `Department ID: ${request.department_id || "—"}`;

      const reason = document.createElement("p");
      reason.textContent =
        `Reason: ${request.request_reason || "—"}`;

      const date = document.createElement("small");
      date.textContent = request.created_at
        ? `Submitted: ${new Date(request.created_at).toLocaleString()}`
        : "";

      const actions = document.createElement("div");
      actions.className = "request-actions";

      const approveButton = document.createElement("button");
      approveButton.type = "button";
      approveButton.textContent = "Approve";

      const rejectButton = document.createElement("button");
      rejectButton.type = "button";
      rejectButton.textContent = "Reject";
      rejectButton.className = "reject-button";

      approveButton.addEventListener("click", () => {
        reviewSupervisorRequest(request.id, "approved", actions);
      });

      rejectButton.addEventListener("click", () => {
        const reasonText = prompt("Enter rejection reason:");

        if (reasonText === null) return;

        if (reasonText.trim().length < 3) {
          alert("Rejection reason must contain at least 3 characters.");
          return;
        }

        reviewSupervisorRequest(
          request.id,
          "rejected",
          actions,
          reasonText.trim()
        );
      });

      actions.append(approveButton, rejectButton);
      card.append(heading, details, department, reason, date, actions);
      requestsList.appendChild(card);
    });

  } catch (error) {
    console.error("Loading supervisor requests failed:", error);
    showMessage(requestsMessage, error.message, "error");
  }
}

// HOSPITAL ADMIN: APPROVE OR REJECT SUPERVISOR REQUEST
async function reviewSupervisorRequest(
  requestId,
  decision,
  actions,
  reason = ""
) {
  if (currentProfile?.role !== "hospital_admin") return;

  const buttons = actions.querySelectorAll("button");
  buttons.forEach((button) => {
    button.disabled = true;
  });

  try {
    const result = await invokeFunction("ha-review-supervisor-request", {
      request_id: requestId,
      decision,
      decision_reason: reason
    });

    showMessage(
      requestsMessage,
      result.message || `Request ${decision} successfully.`,
      "success"
    );

    await loadSupervisorRequests();

  } catch (error) {
    console.error("Supervisor request review failed:", error);
    showMessage(requestsMessage, error.message, "error");

    buttons.forEach((button) => {
      button.disabled = false;
    });
  }
}

refreshRequestsButton.addEventListener("click", () => {
  if (currentProfile?.role === "hospital_admin") {
    loadSupervisorRequests();
  }
});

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


 
async function loadStaffDashboardOverview() {
  const overview = document.getElementById("staff-dashboard-overview");
  if (!overview || !currentProfile?.id || !currentProfile?.hospital_id) return;

  overview.hidden = false;
  const setCard = (id, value, note) => {
    const valueNode = document.getElementById(id);
    if (valueNode) valueNode.textContent = value;
    const noteNode = document.getElementById(id + "-note");
    if (noteNode) noteNode.textContent = note;
  };

  try {
    const { data: staff, error: staffError } = await supabase
      .from("nursing_staff")
      .select("id, onboarding_status, profile_submitted_at, approved_at, ward_id")
      .eq("user_id", currentProfile.id)
      .eq("hospital_id", currentProfile.hospital_id)
      .maybeSingle();

    if (staffError) throw staffError;
    if (!staff) {
      setCard("staff-overview-profile", "Not Linked", "Please contact your hospital HR team.");
      setCard("staff-overview-duty", "Not Available", "Staff record is not linked.");
      setCard("staff-overview-ward", "Not Assigned", "Staff record is not linked.");
      setCard("staff-overview-attendance", "Not Available", "Staff record is not linked.");
      return;
    }

    const profileStatus = {
      approved: "Verified",
      verified: "Verified",
      submitted: "Pending HR",
      under_review: "Under Review",
      correction_required: "Correction Required",
      rejected: "Correction Required",
      draft: "Not Submitted"
    };
    const rawStatus = (staff.onboarding_status || "").toLowerCase();
    setCard(
      "staff-overview-profile",
      profileStatus[rawStatus] || (staff.approved_at ? "Verified" : "Pending"),
      staff.profile_submitted_at ? "Profile submitted for HR verification" : "Complete and submit your profile"
    );

    const now = new Date();
    const dateKey = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();

    // Read the signed-in Staff Nurse's own ward through a narrowly scoped RPC.
    const { data: myWardRows, error: myWardError } = await supabase
      .rpc("nms_get_my_primary_ward");

    if (myWardError) throw myWardError;
    const myWard = Array.isArray(myWardRows) ? myWardRows[0] : myWardRows;

    const [attendanceResult, rosterResult] = await Promise.all([
      supabase.from("staff_attendance")
        .select("check_in_at, check_out_at")
        .eq("hospital_id", currentProfile.hospital_id)
        .eq("nursing_staff_id", staff.id)
        .order("check_in_at", { ascending: false })
        .limit(1),
      supabase.from("duty_rosters")
        .select("shift_id, ward_id, status")
        .eq("hospital_id", currentProfile.hospital_id)
        .eq("staff_id", staff.id)
        .eq("duty_date", dateKey)
        .limit(1)
        .maybeSingle()
    ]);

    if (attendanceResult.error) {
      setCard("staff-overview-attendance", "Unavailable", "Attendance details could not be loaded.");
    } else {
      const latest = attendanceResult.data?.[0];
      const openShift = latest && !latest.check_out_at;
      const latestIsToday = latest && new Date(latest.check_in_at) >= new Date(dayStart);
      const attendanceLabel = openShift ? "Checked In" : latestIsToday ? "Checked Out" : "Not Checked In";
      const attendanceNote = latest?.check_in_at
        ? "Last check-in: " + new Date(latest.check_in_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
        : "No attendance entry found yet today";
      setCard("staff-overview-attendance", attendanceLabel, attendanceNote);
    }

    if (rosterResult.error) {
      const dutyValue = document.getElementById("staff-overview-duty");
      dutyValue?.classList.remove("is-duty-assigned", "is-no-duty");
      setCard("staff-overview-duty", "Unavailable", "Today's roster could not be loaded.");
    } else if (!rosterResult.data) {
      const dutyValue = document.getElementById("staff-overview-duty");
      dutyValue?.classList.remove("is-duty-assigned");
      dutyValue?.classList.add("is-no-duty");
      setCard("staff-overview-duty", "No duty Assigned", "No duty assigned for today.");
    } else {
      const roster = rosterResult.data;
      const dutyValue = document.getElementById("staff-overview-duty");
      dutyValue?.classList.remove("is-no-duty");
      dutyValue?.classList.add("is-duty-assigned");
      let shiftName = roster.status === "off" ? "Weekly Off" : "Duty Assigned";
      let shiftTime = "Today's schedule";
      if (roster.shift_id) {
        const { data: shift } = await supabase.from("shifts")
          .select("shift_name, start_time, end_time")
          .eq("hospital_id", currentProfile.hospital_id)
          .eq("id", roster.shift_id)
          .maybeSingle();
        if (shift) {
          shiftName = shift.shift_name || shiftName;
          shiftTime = [shift.start_time, shift.end_time].filter(Boolean).join(" – ") || shiftTime;
        }
      }
      setCard(
        "staff-overview-duty",
        "Duty Assigned",
        "Duty assigned for today · " + shiftName + " · " + shiftTime
      );
    }

    // Permanent ward assignment is authoritative; today's roster ward is only a fallback
    // for legacy records that do not yet have a permanent assignment.
    const wardId = myWard?.ward_id || staff.ward_id || rosterResult.data?.ward_id;
    if (!wardId) {
      setCard("staff-overview-ward", "Not Assigned", "Ward / Unit assignment is pending from your Ward Incharge.");
    } else {
      setCard(
        "staff-overview-ward",
        myWard?.ward_name || "Ward linked",
        myWard?.assignment_source === "permanent_assignment"
          ? "Your permanent ward / unit"
          : "Existing ward link"
      );
    }
  } catch (error) {
    console.error("Staff Nurse dashboard overview failed:", error);
    setCard("staff-overview-profile", "Unavailable", "Unable to load your profile status.");
    setCard("staff-overview-attendance", "Unavailable", "Unable to load attendance status.");
    const dutyValue = document.getElementById("staff-overview-duty");
    dutyValue?.classList.remove("is-duty-assigned", "is-no-duty");
    setCard("staff-overview-duty", "Unavailable", "Unable to load today's duty.");
    setCard("staff-overview-ward", "Unavailable", "Unable to load ward assignment.");
  }
}

function hideStaffNurseDashboardCards() {
  const main = document.querySelector(".dashboard-main");
  if (!main) return;

  main.querySelector(".dashboard-cards")?.setAttribute("hidden", "");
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

function setupStaffProfileNavigation() {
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

function setupStaffNurseModuleNavigation() {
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
    "patients.html": { title: "Patients", subtitle: "View and search hospital patient records." },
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

function setupMobileSidebar() {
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
