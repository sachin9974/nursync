import { supabase } from "./core/supabase.js";
import { getSession, getProfile, logout } from "./core/auth.js";
import { getStaffDocumentLabel, createStaffDocumentSignedUrl } from "./data/staff-document-data.js";

const $ = id => document.getElementById(id);
const form = $("staff-profile-form");
const message = $("page-message");
const submitButton = $("submit-profile-button");

let currentProfile = null;
let currentStaff = null;
let uploadedDocuments = [];

const DOCUMENTS = [
  { type: "identity_document", label: "Identity Proof", required: true },
  { type: "passport_photo", label: "Passport Size Photo", required: true, imageOnly: true },
  { type: "class_10_certificate", label: "Class 10 Marksheet / Certificate", required: true },
  { type: "class_12_certificate", label: "Class 12 Marksheet / Certificate", required: true },
  { type: "qualification_certificate", label: "Nursing Qualification Certificate", required: true },
  { type: "nursing_marksheet", label: "Nursing Qualification Marksheet / Transcript", required: true },
  { type: "nursing_registration", label: "Nursing Registration Certificate", required: true },
  { type: "experience_certificate", label: "Experience Certificate", conditional: "experience" },
  { type: "relieving_letter", label: "Relieving Letter", conditional: "relieving" },
  { type: "course_certificate", label: "Additional Course Certificate", required: false },
  { type: "other", label: "Other Document", required: false }
];

function showMessage(text, type = "info") {
  message.textContent = text;
  message.className = `onboarding-message ${type}`;
  message.hidden = false;
}
function showDocumentMessage(text, type = "info") {
  const box = $("document-upload-message");
  box.textContent = text;
  box.className = "onboarding-message " + type;
  box.hidden = false;
}
function setValue(id, value) { $(id).value = value ?? ""; }
function formatStatus(value) {
  return (value || "pending").replaceAll("_", " ").replace(/\b\w/g, c => c.toUpperCase());
}
function populateForm(staff) {
  setValue("full-name", staff.full_name);
  setValue("date-of-birth", staff.date_of_birth);
  setValue("gender", staff.gender);
  setValue("mobile-number", staff.mobile_number);
  setValue("address", staff.address);
  setValue("blood-group", staff.blood_group);
  setValue("qualification", staff.qualification);
  setValue("registration-number", staff.registration_number);
  setValue("registration-authority", staff.registration_authority);
  setValue("registration-expiry", staff.registration_expiry_date);
  setValue("experience-years", staff.experience_years);
  $("previously-employed").checked = staff.previously_employed === true;
  setValue("emergency-name", staff.emergency_contact_name);
  setValue("emergency-number", staff.emergency_contact_number);
  setValue("emergency-relationship", staff.emergency_contact_relationship);
  updateConditionalDocuments();
}
function updateConditionalDocuments() {
  const experience = Number($("experience-years").value || 0) > 0;
  const previouslyEmployed = $("previously-employed").checked;
  document.querySelectorAll("[data-document-card]").forEach(card => {
    const type = card.dataset.documentCard;
    if (type === "experience_certificate") card.hidden = !experience;
    if (type === "relieving_letter") card.hidden = !previouslyEmployed;
  });
}
$("experience-years").addEventListener("input", updateConditionalDocuments);
$("previously-employed").addEventListener("change", updateConditionalDocuments);

function latestDocument(type) {
  return uploadedDocuments.find(doc => doc.document_type === type);
}
function renderDocuments() {
  const list = $("staff-uploaded-documents");
  list.replaceChildren();
  for (const doc of uploadedDocuments) {
    const card = document.createElement("article");
    card.className = "uploaded-document-item";
    const name = document.createElement("strong");
    name.textContent = DOCUMENTS.find(x => x.type === doc.document_type)?.label || getStaffDocumentLabel(doc.document_type);
    const file = document.createElement("p");
    file.textContent = doc.file_name || "Uploaded file";
    const status = document.createElement("p");
    status.textContent = "HR Verification: " + formatStatus(doc.verification_status);
    const link = document.createElement("a");
    link.href = "#";
    link.textContent = "View file";
    link.addEventListener("click", async event => {
      event.preventDefault();
      try {
        const signedUrl = await createStaffDocumentSignedUrl(supabase, doc);
        window.open(signedUrl, "_blank", "noopener,noreferrer");
      } catch (error) {
        showDocumentMessage(error.message || "Document open nahi hua. Please try again.", "error");
      }
    });
    card.append(name, file, status, link);
    if (doc.review_remarks) {
      const remarks = document.createElement("p");
      remarks.textContent = "HR Remarks: " + doc.review_remarks;
      card.appendChild(remarks);
    }
    list.appendChild(card);
  }
  if (!uploadedDocuments.length) {
    const empty = document.createElement("p");
    empty.textContent = "Abhi koi document upload nahi hua hai.";
    list.appendChild(empty);
  }
  for (const item of DOCUMENTS) {
    const target = $("document-status-" + item.type);
    if (!target) continue;
    const doc = latestDocument(item.type);
    target.textContent = doc ? "Uploaded • " + formatStatus(doc.verification_status) : (item.required ? "Required • Not uploaded" : "Optional • Not uploaded");
    target.className = doc ? "document-status uploaded" : "document-status missing";
    const button = $("upload-" + item.type);
    if (button) button.textContent = doc ? "Replace Document" : "Upload Document";
  }
}
async function loadStaffDocuments() {
  const { data, error } = await supabase.from("staff_documents")
    .select("id,document_type,file_name,file_path,verification_status,uploaded_at,review_remarks")
    .eq("staff_id", currentStaff.id)
    .eq("hospital_id", currentProfile.hospital_id)
    .order("uploaded_at", { ascending: false });
  if (error) throw error;
  uploadedDocuments = data || [];
  renderDocuments();
}
async function uploadDocument(type) {
  const item = DOCUMENTS.find(x => x.type === type);
  const input = $("file-" + type);
  const file = input.files?.[0];
  if (!file) return showDocumentMessage("Pehle file choose karein.", "error");
  const allowed = item.imageOnly ? ["image/jpeg", "image/png"] : ["application/pdf", "image/jpeg", "image/png"];
  if (!allowed.includes(file.type)) return showDocumentMessage(item.imageOnly ? "Passport photo JPG ya PNG honi chahiye." : "Sirf PDF, JPG ya PNG allowed hai.", "error");
  if (file.size > 5 * 1024 * 1024) return showDocumentMessage("Maximum file size 5 MB hai.", "error");

  const button = $("upload-" + type);
  button.disabled = true;
  button.textContent = "Uploading...";
  try {
    const ext = file.name.split(".").pop().toLowerCase();
    const path = currentProfile.hospital_id + "/" + currentStaff.id + "/" + type + "/" + Date.now() + "-" + crypto.randomUUID() + "." + ext;
    const { error: storageError } = await supabase.storage.from("staff-documents").upload(path, file, { contentType: file.type, cacheControl: "3600", upsert: false });
    if (storageError) throw storageError;
    const { error: rowError } = await supabase.from("staff_documents").insert({
      hospital_id: currentProfile.hospital_id, staff_id: currentStaff.id,
      document_type: type, file_name: file.name, file_path: path, verification_status: "pending"
    });
    if (rowError) {
      await supabase.storage.from("staff-documents").remove([path]);
      throw rowError;
    }
    input.value = "";
    showDocumentMessage(item.label + " successfully upload ho gaya.", "success");
    await loadStaffDocuments();
  } catch (error) {
    console.error("Document upload failed:", error);
    showDocumentMessage(error.message || "Document upload nahi ho paya.", "error");
  } finally {
    button.disabled = false;
    button.textContent = latestDocument(type) ? "Replace Document" : "Upload Document";
  }
}
for (const item of DOCUMENTS) {
  $("upload-" + item.type)?.addEventListener("click", () => uploadDocument(item.type));
}

function validateRequiredDocuments() {
  const missing = DOCUMENTS.filter(item => {
    if (item.required) return !latestDocument(item.type);
    if (item.conditional === "experience" && Number($("experience-years").value || 0) > 0) return !latestDocument(item.type);
    if (item.conditional === "relieving" && $("previously-employed").checked) return !latestDocument(item.type);
    return false;
  });
  if (missing.length) {
    showMessage("Profile submit karne se pehle ye documents upload karein: " + missing.map(x => x.label).join(", "), "error");
    $("staff-document-upload").scrollIntoView({ behavior: "smooth", block: "start" });
    return false;
  }
  return true;
}
function getFormData() {
  return {
    full_name: $("full-name").value.trim(),
    date_of_birth: $("date-of-birth").value,
    gender: $("gender").value,
    mobile_number: $("mobile-number").value.trim(),
    address: $("address").value.trim(),
    blood_group: $("blood-group").value,
    qualification: $("qualification").value,
    registration_number: $("registration-number").value.trim(),
    registration_authority: $("registration-authority").value.trim(),
    registration_expiry_date: $("registration-expiry").value || null,
    experience_years: $("experience-years").value,
    previously_employed: $("previously-employed").checked,
    emergency_contact_name: $("emergency-name").value.trim(),
    emergency_contact_number: $("emergency-number").value.trim(),
    emergency_contact_relationship: $("emergency-relationship").value.trim()
  };
}
async function loadStaffProfile() {
  const session = await getSession();
  if (!session) {
    window.location.replace("login.html");
    return;
  }
  currentProfile = await getProfile(session);
  if (!currentProfile || currentProfile.is_active === false) {
    await logout();
    window.location.replace("login.html");
    return;
  }
  if (currentProfile.role !== "staff_nurse") {
    window.location.replace("dashboard.html");
    return;
  }
  if (!currentProfile.id || !currentProfile.hospital_id) {
    throw new Error("Your account is missing required hospital information. Please contact your administrator.");
  }
  $("staff-name").textContent = currentProfile.full_name || "Staff Nurse";
  const { data, error } = await supabase.from("nursing_staff").select(`
    id, employee_id, temp_employee_id, permanent_employee_id, full_name, date_of_birth,
    gender, mobile_number, address, blood_group, qualification, registration_number,
    registration_authority, registration_expiry_date, experience_years, previously_employed,
    emergency_contact_name, emergency_contact_number, emergency_contact_relationship,
    onboarding_status, rejection_reason, profile_submitted_at
  `).eq("user_id", currentProfile.id).eq("hospital_id", currentProfile.hospital_id).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Your nursing staff record is not linked to this account. Contact HR.");
  currentStaff = data;
  $("temp-employee-id").textContent = data.temp_employee_id || data.employee_id || "Not Assigned";
  $("permanent-employee-id").textContent = data.permanent_employee_id || "Not Assigned";
  await loadStaffDocuments();

  const status = data.onboarding_status || "id_assigned";
  if (["submitted", "under_review", "profile_submitted", "pending_hr_verification", "approved"].includes(status)) {
    form.hidden = true;
    $("submitted-panel").hidden = false;
    $("submitted-message").textContent = status === "approved" ? "Your profile has been approved by HR." : "Your profile has already been submitted. Please wait for HR verification.";
    showMessage("Current status: " + formatStatus(status), "success");
    return;
  }
  if (!["id_assigned", "profile_in_progress", "correction_required"].includes(status)) {
    form.hidden = true;
    showMessage("Your profile cannot be edited at this stage. Current status: " + formatStatus(status), "error");
    return;
  }
  populateForm(data);
  form.hidden = false;
  if (status === "correction_required") {
    showMessage(data.rejection_reason ? "HR Correction Remarks: " + data.rejection_reason + " — Aapki purani details neeche auto-filled hain. Pura form review karke required changes karein." : "HR ne correction request ki hai. Puri purani details auto-filled hain; review karke changes karein.", "correction-remarks");
    submitButton.textContent = "Resubmit Corrected Profile for HR Verification";
  } else {
    showMessage("Pehle poora form review karein aur required documents upload karein.", "info");
  }
}
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (!currentProfile || !currentStaff || !form.reportValidity()) return;
  if (!validateRequiredDocuments()) return;
  const body = getFormData();
  if (!/^[0-9]{10}$/.test(body.mobile_number)) return showMessage("Enter a valid 10-digit mobile number.", "error");
  if (!/^[0-9]{10}$/.test(body.emergency_contact_number)) return showMessage("Enter a valid emergency contact number.", "error");
  submitButton.disabled = true;
  submitButton.textContent = "Submitting...";
  showMessage("Submitting your profile for HR verification...", "info");
  try {
    const { data, error } = await supabase.functions.invoke("staff-submit-onboarding", { body });
    if (error) {
      let msg = error.message || "Profile submission failed.";
      try { if (error.context instanceof Response) { const result = await error.context.json(); msg = result.error || msg; } } catch {}
      throw new Error(msg);
    }
    if (!data?.success) throw new Error(data?.error || "Profile submission failed.");
    form.hidden = true;
    $("submitted-panel").hidden = false;
    $("submitted-message").textContent = data.message || "Your profile has been submitted for HR verification.";
    showMessage("Profile submitted successfully.", "success");
  } catch (error) {
    console.error("Profile submission error:", error);
    showMessage(error.message || "Unable to submit profile.", "error");
    submitButton.disabled = false;
    submitButton.textContent = currentStaff?.onboarding_status === "correction_required" ? "Resubmit Corrected Profile for HR Verification" : "Submit Profile for HR Verification";
  }
});
$("logout-button")?.addEventListener("click", async () => {
  await logout();
  window.location.replace("login.html");
});

loadStaffProfile().catch(error => {
  console.error("Staff profile loading error:", error);
  form.hidden = true;
  showMessage(error.message || "Unable to load your profile.", "error");
});
