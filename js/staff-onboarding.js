
import { supabase } from "./supabase.js";
import { getProfile, logout } from "./auth.js";

const $ = id => document.getElementById(id);

const form = $("staff-profile-form");
const message = $("page-message");
const submitButton = $("submit-profile-button");

let currentProfile = null;
let currentStaff = null;
let uploadedDocuments = [];

function showMessage(text, type = "info") {
  message.textContent = text;
  message.className = `onboarding-message ${type}`;
  message.hidden = false;
}

function setValue(id, value) {
  $(id).value = value ?? "";
}

function formatStatus(status) {
  return (status || "id_assigned")
    .replaceAll("_", " ")
    .replace(/\b\w/g, char => char.toUpperCase());
}

function lockForm() {
  form.querySelectorAll("input, select, textarea, button")
    .forEach(element => {
      element.disabled = true;
    });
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
  setValue("emergency-name", staff.emergency_contact_name);
  setValue("emergency-number", staff.emergency_contact_number);
  setValue("emergency-relationship", staff.emergency_contact_relationship);
}

async function loadStaffDocuments() {
  const list = $("staff-uploaded-documents");
  if (!list || !currentStaff) return;

  list.replaceChildren();
  const loading = document.createElement("p");
  loading.textContent = "Checking uploaded documents...";
  list.appendChild(loading);

  try {
    const { data, error } = await supabase
      .from("staff_documents")
      .select("id,document_type,file_name,file_path,verification_status,uploaded_at,review_remarks")
      .eq("staff_id", currentStaff.id)
      .eq("hospital_id", currentProfile.hospital_id)
      .order("uploaded_at", { ascending: false });

    if (error) throw error;
    uploadedDocuments = data || [];
    list.replaceChildren();

    if (!uploadedDocuments.length) {
      const empty = document.createElement("p");
      empty.textContent = "Abhi koi document upload nahi hua hai.";
      list.appendChild(empty);
      return;
    }

    for (const doc of uploadedDocuments) {
      const card = document.createElement("article");
      card.className = "onboarding-document-item";

      const title = document.createElement("h4");
      title.textContent = String(doc.document_type || "document")
        .replaceAll("_", " ").replace(/\\b\\w/g, c => c.toUpperCase());

      const filename = document.createElement("p");
      filename.textContent = "File: " + (doc.file_name || "Document");

      const status = document.createElement("p");
      status.textContent = "Verification: " + String(doc.verification_status || "pending")
        .replaceAll("_", " ").replace(/\\b\\w/g, c => c.toUpperCase());

      const link = document.createElement("a");
      link.textContent = "View uploaded document";
      link.href = "#";
      link.addEventListener("click", async event => {
        event.preventDefault();
        const { data: signed, error: urlError } = await supabase.storage
          .from("staff-documents")
          .createSignedUrl(doc.file_path, 300);
        if (urlError || !signed?.signedUrl) {
          showDocumentUploadMessage("Document open nahi ho paya. Please try again.", "error");
          return;
        }
        window.open(signed.signedUrl, "_blank", "noopener,noreferrer");
      });

      card.append(title, filename, status, link);
      if (doc.review_remarks) {
        const remarks = document.createElement("p");
        remarks.textContent = "HR Remarks: " + doc.review_remarks;
        card.appendChild(remarks);
      }
      list.appendChild(card);
    }
  } catch (error) {
    console.error("Loading staff documents failed:", error);
    list.replaceChildren();
    const errorText = document.createElement("p");
    errorText.textContent = "Documents load nahi ho paye: " + (error.message || "Unknown error");
    list.appendChild(errorText);
  }
}

function showDocumentUploadMessage(text, type = "info") {
  const box = $("document-upload-message");
  if (!box) return;
  box.textContent = text;
  box.className = "onboarding-message " + type;
  box.hidden = false;
}

async function uploadStaffDocument() {
  if (!currentProfile || !currentStaff) {
    showDocumentUploadMessage("Staff profile load nahi hua. Page refresh karein.", "error");
    return;
  }

  const type = $("staff-document-type").value;
  const file = $("staff-document-file").files?.[0];
  if (!type || !file) {
    showDocumentUploadMessage("Document type aur file dono select karein.", "error");
    return;
  }

  const allowedTypes = ["application/pdf", "image/jpeg", "image/png"];
  if (!allowedTypes.includes(file.type)) {
    showDocumentUploadMessage("Sirf PDF, JPG ya PNG file upload karein.", "error");
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    showDocumentUploadMessage("File size 5 MB se kam honi chahiye.", "error");
    return;
  }

  const button = $("upload-staff-document-button");
  button.disabled = true;
  button.textContent = "Uploading...";
  showDocumentUploadMessage("Document upload ho raha hai...", "info");

  const extension = file.name.split(".").pop().toLowerCase();
  const safeName = Date.now() + "-" + crypto.randomUUID() + "." + extension;
  const filePath = currentProfile.hospital_id + "/" + currentStaff.id + "/" + type + "/" + safeName;

  try {
    const { error: uploadError } = await supabase.storage
      .from("staff-documents")
      .upload(filePath, file, {
        cacheControl: "3600",
        contentType: file.type,
        upsert: false
      });
    if (uploadError) throw uploadError;

    const { error: insertError } = await supabase
      .from("staff_documents")
      .insert({
        hospital_id: currentProfile.hospital_id,
        staff_id: currentStaff.id,
        document_type: type,
        file_name: file.name,
        file_path: filePath,
        verification_status: "pending"
      });

    if (insertError) {
      await supabase.storage.from("staff-documents").remove([filePath]);
      throw insertError;
    }

    $("staff-document-type").value = "";
    $("staff-document-file").value = "";
    showDocumentUploadMessage("Document successfully upload ho gaya. HR verification ke liye pending hai.", "success");
    await loadStaffDocuments();
  } catch (error) {
    console.error("Staff document upload error:", error);
    showDocumentUploadMessage(error.message || "Document upload nahi ho paya.", "error");
  } finally {
    button.disabled = false;
    button.textContent = "Upload Document";
  }
}

$("upload-staff-document-button")?.addEventListener("click", uploadStaffDocument);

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
    emergency_contact_name: $("emergency-name").value.trim(),
    emergency_contact_number: $("emergency-number").value.trim(),
    emergency_contact_relationship:
      $("emergency-relationship").value.trim()
  };
}

async function loadStaffProfile() {
  currentProfile = await getProfile();

  if (currentProfile.role !== "staff_nurse") {
    window.location.replace("dashboard.html");
    return;
  }

  $("staff-name").textContent = currentProfile.full_name || "Staff Nurse";

  const { data, error } = await supabase
    .from("nursing_staff")
    .select(`
      id,
      employee_id,
      temp_employee_id,
      permanent_employee_id,
      full_name,
      date_of_birth,
      gender,
      mobile_number,
      address,
      blood_group,
      qualification,
      registration_number,
      registration_authority,
      registration_expiry_date,
      experience_years,
      emergency_contact_name,
      emergency_contact_number,
      emergency_contact_relationship,
      onboarding_status,
      rejection_reason,
      profile_submitted_at
    `)
    .eq("user_id", currentProfile.id)
    .eq("hospital_id", currentProfile.hospital_id)
    .maybeSingle();

  if (error) throw error;

  if (!data) {
    throw new Error(
      "Your nursing staff record is not linked to this account. Contact HR."
    );
  }

  currentStaff = data;

  $("temp-employee-id").textContent =
    data.temp_employee_id || data.employee_id || "Not Assigned";

  $("permanent-employee-id").textContent =
    data.permanent_employee_id || "Not Assigned";

  const status = data.onboarding_status || "id_assigned";

  await loadStaffDocuments();

  if (["submitted", "under_review", "profile_submitted", "pending_hr_verification", "approved"].includes(status)) {
    form.hidden = true;
    $("submitted-panel").hidden = false;

    $("submitted-message").textContent =
      status === "approved"
        ? "Your profile has been approved by HR."
        : "Your profile has already been submitted. Please wait for HR verification.";

    showMessage(`Current status: ${formatStatus(status)}`, "success");
    return;
  }

  if (!["id_assigned", "profile_in_progress", "correction_required"].includes(status)) {
    form.hidden = true;
    showMessage(
      `Your profile cannot be edited at this stage. Current status: ${formatStatus(status)}. Please contact HR.`,
      "error"
    );
    return;
  }

  populateForm(data);
  form.hidden = false;

  if (status === "correction_required" || status === "rejected") {
    const remarks = (data.rejection_reason || "").trim();
    showMessage(
      remarks
        ? `HR has requested corrections: ${remarks}. Your previous details have been restored below. Review the complete form, edit only what is needed, and resubmit.`
        : "HR has requested corrections. Your previous details have been restored below. Review the complete form, edit only what is needed, and resubmit.",
      "info"
    );
    submitButton.textContent = "Resubmit Corrected Profile for HR Verification";
  } else {
    showMessage("Please complete all required fields.", "info");
  }
}

form.addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentProfile || !currentStaff) return;

  if (!form.reportValidity()) return;

  const body = getFormData();

  if (!/^[0-9]{10}$/.test(body.mobile_number)) {
    showMessage("Enter a valid 10-digit mobile number.", "error");
    return;
  }

  if (!/^[0-9]{10}$/.test(body.emergency_contact_number)) {
    showMessage("Enter a valid emergency contact number.", "error");
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Submitting...";

  showMessage("Submitting your profile for HR verification...", "info");

  try {
    const { data, error } = await supabase.functions.invoke(
      "staff-submit-onboarding",
      { body }
    );

    if (error) {
      let errorMessage = error.message || "Profile submission failed.";

      try {
        if (error.context instanceof Response) {
          const result = await error.context.json();
          errorMessage = result.error || errorMessage;
        }
      } catch {
        // Retain original error.
      }

      throw new Error(errorMessage);
    }

    if (!data?.success) {
      throw new Error(data?.error || "Profile submission failed.");
    }

    form.hidden = true;
    $("submitted-panel").hidden = false;

    $("submitted-message").textContent =
      data.message || "Your profile has been submitted for HR verification.";

    showMessage("Profile submitted successfully. Your corrected profile has been sent to HR for verification.", "success");

  } catch (error) {
    console.error("Profile submission error:", error);
    showMessage(error.message || "Unable to submit profile.", "error");

    submitButton.disabled = false;
    submitButton.textContent = currentStaff?.onboarding_status === "correction_required"
      ? "Resubmit Corrected Profile for HR Verification"
      : "Submit Profile for HR Verification";
  }
});

$("logout-button").addEventListener("click", async () => {
  try {
    await logout();
    window.location.replace("login.html");
  } catch (error) {
    alert("Logout Error: " + error.message);
  }
});

loadStaffProfile().catch(error => {
  console.error("Staff profile loading error:", error);
  form.hidden = true;
  showMessage(error.message || "Unable to load your profile.", "error");
});
