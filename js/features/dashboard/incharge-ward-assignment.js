import { buildInchargeWardAssignmentChanges } from "./incharge-ward-assignment-utils.js";
import { createLatestRequestGuard } from "../../core/latest-request-guard.js";

// Nursing Superintendent: assign active hospital wards to a Ward Incharge.
// State is local to this feature; the page injects its authenticated dependencies.
export function initializeInchargeWardAssignment({ supabase, profile, accountSection, showMessage }) {
  if (profile?.role !== "nursing_superintendent" || !profile.hospital_id || !accountSection) return;

  let inchargeWardAssignmentPanel = null;
  let inchargeWardAssignee = null;
  let inchargeWardOptions = null;
  let inchargeWardAssignmentMessage = null;
  let inchargeWardProfiles = [];
  let inchargeWardList = [];
  const assignmentLoadGuard = createLatestRequestGuard();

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
  if (profile?.role !== "nursing_superintendent" || !inchargeWardAssignee) return;

  showMessage(inchargeWardAssignmentMessage, "Loading Ward Incharge accounts and active Wards...");
  inchargeWardAssignee.disabled = true;

  try {
    const [profilesResult, wardsResult] = await Promise.all([
      supabase.from("profiles")
        .select("id, full_name, email")
        .eq("hospital_id", profile.hospital_id)
        .eq("role", "ward_incharge")
        .eq("is_active", true)
        .order("full_name"),
      supabase.from("wards")
        .select("id, ward_name, department_id")
        .eq("hospital_id", profile.hospital_id)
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
  const requestId = assignmentLoadGuard.next();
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
      .eq("hospital_id", profile.hospital_id)
      .eq("nursing_incharge_id", inchargeWardAssignee.value);

    if (error) throw error;
    if (!assignmentLoadGuard.isCurrent(requestId)) return;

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
    if (!assignmentLoadGuard.isCurrent(requestId)) return;
    console.error("Loading selected Ward Incharge assignments failed:", error);
    showMessage(inchargeWardAssignmentMessage, error.message || "Unable to load current assignments.", "error");
  }
}

async function saveInchargeWardAssignments() {
  if (profile?.role !== "nursing_superintendent" || !inchargeWardAssignee?.value) {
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
      .select("ward_id, is_active")
      .eq("hospital_id", profile.hospital_id)
      .eq("nursing_incharge_id", inchargeId);

    if (existingError) throw existingError;

    const changes = buildInchargeWardAssignmentChanges(existing || [], selectedWardIds);

    if (changes.toActivate.length) {
      const { error } = await supabase
        .from("nursing_incharge_ward_assignments")
        .upsert(
          changes.toActivate.map(wardId => ({
            hospital_id: profile.hospital_id,
            nursing_incharge_id: inchargeId,
            ward_id: wardId,
            assigned_by: profile.id,
            is_active: true
          })),
          { onConflict: "hospital_id,nursing_incharge_id,ward_id" }
        );

      if (error) throw error;
    }

    if (changes.toDeactivate.length) {
      const { error } = await supabase
        .from("nursing_incharge_ward_assignments")
        .update({ is_active: false })
        .eq("hospital_id", profile.hospital_id)
        .eq("nursing_incharge_id", inchargeId)
        .in("ward_id", changes.toDeactivate);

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

  createInchargeWardAssignmentPanel();
  loadInchargeWardAssignmentOptions();
}
