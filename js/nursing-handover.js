import { supabase } from "./supabase.js";
import { getSession, getProfile } from "./auth.js";

const tabs = Array.from(document.querySelectorAll(".handover-tab[data-view]"));
const panels = Array.from(document.querySelectorAll(".handover-view[data-panel]"));

function showHandoverView(viewName) {
  const target = panels.find(panel => panel.dataset.panel === viewName);
  if (!target) return;

  panels.forEach(panel => {
    const active = panel === target;
    panel.hidden = !active;
    panel.classList.toggle("is-visible", active);
  });

  tabs.forEach(tab => {
    const active = tab.dataset.view === viewName;
    tab.classList.toggle("is-active", active);
    if (active) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  });
}

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function setText(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function showLoadError(message) {
  const status = document.getElementById("handover-data-status");
  if (!status) return;
  status.textContent = message;
  status.classList.add("is-error");
}

async function loadNurseWardContext() {
  const session = await getSession();
  if (!session) {
    window.location.replace("login.html");
    return;
  }

  const profile = await getProfile();
  if (!profile || profile.role !== "staff_nurse" || !profile.hospital_id) {
    showLoadError("Nursing Handover is available to authorized Staff Nurse accounts only.");
    return;
  }

  const { data: staff, error: staffError } = await supabase
    .from("nursing_staff")
    .select("id, full_name, ward_id, employment_status")
    .eq("hospital_id", profile.hospital_id)
    .eq("user_id", profile.id)
    .maybeSingle();

  if (staffError) throw staffError;
  if (!staff) {
    setText("handover-today-ward", "Not assigned");
    setText("handover-current-duty", "Staff profile not linked");
    setText("handover-data-status", "Your nursing staff profile is not linked to this login.");
    return;
  }

  const today = localDateString();
  const { data: duty, error: dutyError } = await supabase
    .from("duty_rosters")
    .select("id, ward_id, shift_id, duty_date, status")
    .eq("hospital_id", profile.hospital_id)
    .eq("staff_id", staff.id)
    .eq("duty_date", today)
    .maybeSingle();

  if (dutyError) throw dutyError;

  const wardId = duty?.ward_id || staff.ward_id || null;
  let wardName = "Not assigned";

  if (wardId) {
    const { data: ward, error: wardError } = await supabase
      .from("wards")
      .select("id, ward_name")
      .eq("hospital_id", profile.hospital_id)
      .eq("id", wardId)
      .maybeSingle();

    if (wardError) throw wardError;
    wardName = ward?.ward_name || "Ward unavailable";
  }

  let shiftLabel = duty ? "Duty assigned" : "No duty assigned today";
  if (duty?.shift_id) {
    const { data: shift, error: shiftError } = await supabase
      .from("shifts")
      .select("shift_name, start_time, end_time")
      .eq("hospital_id", profile.hospital_id)
      .eq("id", duty.shift_id)
      .maybeSingle();

    if (shiftError) throw shiftError;
    if (shift) {
      const start = shift.start_time ? shift.start_time.slice(0, 5) : "";
      const end = shift.end_time ? shift.end_time.slice(0, 5) : "";
      shiftLabel = `${shift.shift_name}${start && end ? ` · ${start}–${end}` : ""}`;
    }
  }

  setText("handover-today-ward", wardName);
  setText("handover-current-duty", shiftLabel);
  setText(
    "handover-data-status",
    duty
      ? "Your current ward and duty are connected from the existing roster."
      : "Your staff profile is connected. No duty roster entry was found for today."
  );

  const prepareNotice = document.getElementById("handover-assignment-notice");
  if (prepareNotice) {
    prepareNotice.textContent = duty
      ? `Today's duty ward: ${wardName}. Patient assignments are not yet available to Staff Nurse through the current admissions access policy, so patient records are not displayed here.`
      : "No duty assigned for today. Patient handover preparation remains unavailable until an authorized ward assignment is present.";
  }
}

tabs.forEach(tab => {
  tab.addEventListener("click", () => showHandoverView(tab.dataset.view));
});

document.querySelectorAll("[data-open-view]").forEach(button => {
  button.addEventListener("click", () => showHandoverView(button.dataset.openView));
});

showHandoverView("overview");
loadNurseWardContext().catch(error => {
  console.error("Nursing Handover context loading failed:", error);
  showLoadError("Unable to load your authorized ward and duty details. Please refresh or contact your nursing administrator.");
});
