import { getPendingStaffProfileReviews, getStaffProfilePreviewUrl } from "../../application/use-cases/hr-staff-workflows.js";
// HR / Hospital Admin nursing staff profile review workflow.
// Existing hospital scoping, signed document preview and review edge function are retained.
export function initializeStaffProfileReview({ role, profile, supabase, invokeFunction, showMessage, formatOnboardingLabel, staffProfileReviewNav, staffProfileReviewPanel, staffProfileReviewMessage, pendingStaffProfilesList, refreshStaffProfilesButton }) {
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
  if (!["hr_manager", "hospital_admin"].includes(profile?.role)) return;
  if (!pendingStaffProfilesList || !staffProfileReviewMessage) return;

  pendingStaffProfilesList.replaceChildren();
  showMessage(staffProfileReviewMessage, "Loading submitted profiles...", "info");

  try {
    const { staff, documents } = await getPendingStaffProfileReviews({ supabase, profile });

    if (!staff?.length) {
      showMessage(staffProfileReviewMessage, "No pending staff profiles.", "success");
      pendingStaffProfilesList.replaceChildren();
      return;
    }

    const staffIds = staff.map((record) => record.id);
    const { data: documents, error: documentsError } = await supabase
      .from("staff_documents")
      .select("id, staff_id, document_type, file_name, file_path, verification_status, uploaded_at")
      .eq("hospital_id", profile.hospital_id)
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
              const signedUrl = await getStaffProfilePreviewUrl({ supabase, profile, filePath: doc.file_path });
              window.open(signedUrl, "_blank", "noopener,noreferrer");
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
  if (!["hr_manager", "hospital_admin"].includes(profile?.role)) {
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

  configureStaffProfileReview(role);
}
