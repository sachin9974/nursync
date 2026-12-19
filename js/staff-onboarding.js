
import { supabase } from "./supabase.js";
import { getProfile, logout } from "./auth.js";

const $ = id => document.getElementById(id);

const form = $("staff-profile-form");
const message = $("page-message");
const submitButton = $("submit-profile-button");

let currentProfile = null;
let currentStaff = null;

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

  if (["profile_submitted", "pending_hr_verification", "approved"].includes(status)) {
    form.hidden = true;
    $("submitted-panel").hidden = false;

    $("submitted-message").textContent =
      status === "approved"
        ? "Your profile has been approved by HR."
        : "Your profile has already been submitted. Please wait for HR verification.";

    showMessage(`Current status: ${formatStatus(status)}`, "success");
    return;
  }

  if (!["id_assigned", "correction_required", "rejected"].includes(status)) {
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
    showMessage(
      "HR has requested changes. Please review your details and submit the corrected profile.",
      "info"
    );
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

    showMessage("Profile submitted successfully.", "success");

  } catch (error) {
    console.error("Profile submission error:", error);
    showMessage(error.message || "Unable to submit profile.", "error");

    submitButton.disabled = false;
    submitButton.textContent = "Submit Profile for HR Verification";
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
