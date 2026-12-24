import { renderRoleSidebar } from "./components/role-sidebar-renderer.js?v=hybrid-menu-20261221-3";
import { supabase } from "./core/supabase.js";
import { getSession, getProfile, logout } from "./core/auth.js";
import { getStaffDocumentLabel, createStaffDocumentSignedUrl } from "./data/staff-document-data.js";
import { getStaffDocumentsForReview, verifyStaffDocument } from "./application/use-cases/hr-staff-workflows.js";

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
const documentRoles = ["hospital_admin", "hr_manager"];
let viewer = null;

function showMessage(message, type = "info") {
  const box = $("page-message");
  box.textContent = message;
  box.className = "documents-message " + type;
}
function display(value) {
  if (value === null || value === undefined || value === "") return "—";
  return String(value).replaceAll("_", " ");
}
function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-IN");
}
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
async function openDocument(doc, button, download = false) {
  button.disabled = true;
  const original = button.textContent;
  button.textContent = "Please wait...";
  try {
    const signedUrl = await createStaffDocumentSignedUrl(supabase, doc, { download });
    window.open(signedUrl, "_blank", "noopener,noreferrer");
  } catch (error) {
    showMessage(error.message || "Unable to open document.", "error");
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
}
function renderDocument(doc) {
  const card = element("article", "staff-document-card");
  const info = element("div", "staff-document-info");
  info.append(
    element("h3", "", getStaffDocumentLabel(doc.document_type)),
    element("p", "", doc.file_name || "Uploaded file"),
    element("p", "document-meta", "Verification: " + display(doc.verification_status)),
    element("p", "document-meta", "Uploaded: " + formatDate(doc.uploaded_at))
  );
  if (doc.review_remarks) info.appendChild(element("p", "document-remarks", "HR remarks: " + doc.review_remarks));
  const actions = element("div", "staff-document-actions");
  const preview = element("button", "document-action-button", "Preview");
  preview.type = "button";
  preview.addEventListener("click", () => openDocument(doc, preview, false));
  const download = element("button", "document-action-button secondary", "Download");
  download.type = "button";
  download.addEventListener("click", () => openDocument(doc, download, true));
  actions.append(preview, download);
  card.append(info, actions);

  if (doc.verification_status === "pending") {
    const remarks = element("textarea", "document-review-remarks");
    remarks.placeholder = "Remarks (required for rejection or correction)";
    const reviewActions = element("div", "document-review-actions");
    [
      ["Approve", "verified", "approve"],
      ["Reject", "rejected", "reject"],
      ["Request Correction", "correction_required", "correction"]
    ].forEach(([label, status, className]) => {
      const action = element("button", className, label);
      action.type = "button";
      action.addEventListener("click", async () => {
        const note = remarks.value.trim();
        if (["rejected", "correction_required"].includes(status) && !note) {
          showMessage("Please enter remarks before rejecting or requesting correction.", "error");
          remarks.focus();
          return;
        }
        reviewActions.querySelectorAll("button").forEach(button => button.disabled = true);
        showMessage("Saving document verification...", "info");
        try {
          await verifyStaffDocument({ supabase, profile: viewer, documentId: doc.id, status, remarks: note });
          showMessage("Document verification updated.", "success");
          window.location.reload();
        } catch (error) {
          showMessage(error.message || "Unable to update document verification.", "error");
          reviewActions.querySelectorAll("button").forEach(button => button.disabled = false);
        }
      });
      reviewActions.appendChild(action);
    });
    card.append(remarks, reviewActions);
  }
  return card;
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
    if (!documentRoles.includes(viewer.role) || !viewer.hospital_id) {
      showMessage("Access denied. Document Verification permission is required.", "error");
      return;
    }
    $("viewer-name").textContent = viewer.full_name || "User";
    $("viewer-role").textContent = viewer.role.replaceAll("_", " ");
    const staffId = new URLSearchParams(window.location.search).get("staff_id");
    if (!staffId) throw new Error("Staff record ID is missing.");

    const { staff, documents: docs } = await getStaffDocumentsForReview({ supabase, profile: viewer, staffId });

    $("staff-name").textContent = staff.full_name || "Staff Name";
    $("staff-employee-id").textContent = staff.permanent_employee_id || staff.employee_id || staff.temp_employee_id || "Employee ID not assigned";
    $("staff-summary").hidden = false;
    $("staff-documents").hidden = false;
    const list = $("documents-list");
    list.replaceChildren();
    if (!docs.length) {
      list.appendChild(element("p", "empty-documents", "No documents uploaded by this staff member."));
    } else {
      docs.forEach(doc => list.appendChild(renderDocument(doc)));
    }
    showMessage(docs.length + " document(s) found for this staff member.", "success");
  } catch (error) {
    console.error("Staff documents page error:", error);
    showMessage(error.message || "Unable to load staff documents.", "error");
  }
}
$("logout-button")?.addEventListener("click", async () => {
  await logout();
  window.location.replace("login.html");
});
initialize();
