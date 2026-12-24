import { renderRoleSidebar } from "./components/role-sidebar-renderer.js?v=hybrid-menu-20261221-3";
import { supabase } from "./core/supabase.js";
import { getSession, getProfile, logout } from "./core/auth.js";
import {
  fetchDepartments,
  fetchWards,
  fetchActiveWardAssignments,
  getStaffDepartmentName,
  getStaffWardName,
  getStaffPhotoUrl
} from "./data/nursing-staff-data.js?v=20261220-shared-3";
import { getStaffDocumentLabel, createStaffDocumentSignedUrl } from "./data/staff-document-data.js";
import { getHrStaffProfile, getHrStaffProfileDocuments } from "./application/use-cases/hr-staff-workflows.js";

const $ = id => document.getElementById(id);

function setupMobileSidebar() {
  const sidebar = document.querySelector(".sidebar");
  const toggle = sidebar?.querySelector(".sidebar-toggle");
  const nav = sidebar?.querySelector(".sidebar-nav");
  if (!sidebar || !toggle || !nav) return;
  toggle.addEventListener("click", () => {
    const isOpen = sidebar.classList.toggle("mobile-open");
    toggle.setAttribute("aria-expanded", String(isOpen));
    toggle.textContent = isOpen ? "✕ Close Menu" : "☰ Menu";
  });
  nav.addEventListener("click", event => {
    if (event.target.closest("a") && window.matchMedia("(max-width: 650px)").matches) {
      sidebar.classList.remove("mobile-open");
      toggle.setAttribute("aria-expanded", "false");
      toggle.textContent = "☰ Menu";
    }
  });
}
let viewer = null;

function showMessage(message, type = "info") {
  const box = $("profile-message");
  box.textContent = message;
  box.className = "profile-message " + type;
}
function displayValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value).replaceAll("_", " ");
}
function addDetail(targetId, label, value) {
  const item = document.createElement("div");
  item.className = "profile-detail";
  const title = document.createElement("span");
  title.textContent = label;
  const content = document.createElement("strong");
  content.textContent = displayValue(value);
  item.append(title, content);
  $(targetId).appendChild(item);
}
function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-IN");
}

async function renderDocuments(staffId) {
  const list = $("staff-documents");
  const data = await getHrStaffProfileDocuments({ supabase, profile: viewer, staffId });
  list.replaceChildren();
  if (!data?.length) {
    const empty = document.createElement("p");
    empty.textContent = "No documents uploaded yet.";
    list.appendChild(empty);
    return;
  }
  for (const doc of data) {
    const card = document.createElement("article");
    card.className = "profile-document";
    const info = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = getStaffDocumentLabel(doc.document_type);
    const file = document.createElement("p");
    file.textContent = doc.file_name || "Uploaded file";
    const status = document.createElement("small");
    status.textContent = "Verification: " + displayValue(doc.verification_status) + " • Uploaded: " + formatDate(doc.uploaded_at);
    info.append(name, file, status);
    if (doc.review_remarks) {
      const remarks = document.createElement("p");
      remarks.textContent = "HR remarks: " + doc.review_remarks;
      info.appendChild(remarks);
    }
    const open = document.createElement("button");
    open.type = "button";
    open.textContent = "View / Download";
    open.addEventListener("click", async () => {
      open.disabled = true;
      try {
        const signedUrl = await createStaffDocumentSignedUrl(supabase, doc, { download: true });
        window.open(signedUrl, "_blank", "noopener,noreferrer");
      } catch (err) {
        showMessage(err.message || "Unable to open this document.", "error");
      } finally {
        open.disabled = false;
      }
    });
    card.append(info, open);
    list.appendChild(card);
  }
}
async function initialize() {
  try {
    const session = await getSession();
    if (!session) {
      window.location.replace("login.html");
      return;
    }
    viewer = await getProfile(session);
    renderRoleSidebar(document.querySelector(".sidebar-nav"), viewer?.role);
    setupMobileSidebar();
    if (!viewer || viewer.is_active === false) {
      await logout();
      window.location.replace("login.html");
      return;
    }
    if (viewer.role !== "hr_manager" || !viewer.hospital_id) {
      showMessage("Access denied. This page is available to the HR Manager of the same hospital only.", "error");
      return;
    }
    $("viewer-name").textContent = viewer.full_name || "HR Manager";
    const staffId = new URLSearchParams(window.location.search).get("staff_id");
    if (!staffId) throw new Error("Staff record ID is missing.");
    const staff = await getHrStaffProfile({ supabase, profile: viewer, staffId });
    if (!staff) throw new Error("Staff profile not found in your hospital.");
    $("staff-full-name").textContent = staff.full_name || "Staff Name";
    $("staff-employee-id").textContent = staff.permanent_employee_id || staff.employee_id || staff.temp_employee_id || "Employee ID not assigned";
    $("staff-status").textContent = displayValue(staff.employment_status);
    const photoUrl = await getStaffPhotoUrl(supabase, staff.profile_photo_url);
    if (photoUrl) {
      $("staff-photo").src = photoUrl;
      $("staff-photo").hidden = false;
    }
    const [departments, wards, wardAssignments] = await Promise.all([
      fetchDepartments(supabase, viewer.hospital_id),
      fetchWards(supabase, viewer.hospital_id),
      fetchActiveWardAssignments(supabase, viewer.hospital_id, staff.id)
    ]);
    const departmentName = getStaffDepartmentName(staff, departments);
    const wardName = getStaffWardName(staff, wards, wardAssignments);
    [
      ["Full Name", staff.full_name], ["Date of Birth", formatDate(staff.date_of_birth)],
      ["Gender", staff.gender], ["Mobile Number", staff.mobile_number],
      ["Residential Address", staff.address], ["Blood Group", staff.blood_group]
    ].forEach(([label, value]) => addDetail("personal-details", label, value));
    [
      ["Highest Qualification", staff.qualification], ["Registration Number", staff.registration_number],
      ["Registration Authority", staff.registration_authority],
      ["Registration Expiry", formatDate(staff.registration_expiry_date)],
      ["Experience (Years)", staff.experience_years]
    ].forEach(([label, value]) => addDetail("qualification-details", label, value));
    [
      ["Contact Person", staff.emergency_contact_name], ["Mobile Number", staff.emergency_contact_number],
      ["Relationship", staff.emergency_contact_relationship]
    ].forEach(([label, value]) => addDetail("emergency-details", label, value));
    [
      ["Temporary Employee ID", staff.temp_employee_id], ["Permanent Employee ID", staff.permanent_employee_id],
      ["Designation", staff.designation], ["Department", departmentName],
      ["Ward", wardName], ["Joining Date", formatDate(staff.joining_date)],
      ["Employment Type", staff.employment_type],
      ["Employment Status", staff.employment_status], ["Profile Status", staff.onboarding_status],
      ["Previously Employed", staff.previously_employed ? "Yes" : "No"],
      ["Profile Submitted", formatDate(staff.profile_submitted_at)],
      ["Staff Record Created", formatDate(staff.created_at)]
    ].forEach(([label, value]) => addDetail("employment-details", label, value));
    await renderDocuments(staff.id);
    $("profile-content").hidden = false;
    $("profile-message").hidden = true;
  } catch (error) {
    console.error("HR staff profile error:", error);
    showMessage(error.message || "Unable to load staff profile.", "error");
  }
}
$("logout-button")?.addEventListener("click", async () => {
  await logout();
  window.location.replace("login.html");
});
initialize();