import { supabase } from "./core/supabase.js";
import { getSession, getProfile } from "./core/auth.js";
import { canUseRolePolicy } from "./core/authorization.js?v=20261224-nursing-admin-only-2";
import { getNursingStructure } from "./application/use-cases/nursing-structure-workflows.js";
import {
  ensureDefaultNursingStructure,
  DEFAULT_TEMPLATE_BED_COUNT
} from "./application/use-cases/nursing-structure-template.js";

const $ = id => document.getElementById(id);
let profile = null;
let busy = false;

function setMessage(message, type = "") {
  const target = $("page-message");
  if (!target) return;
  target.textContent = message;
  target.className = ("department-message " + type).trim();
}

function renderStats(structure) {
  $("stat-floors").textContent = structure.floors.length;
  $("stat-departments").textContent = structure.departments.length;
  $("stat-rooms").textContent = structure.rooms.length;
  $("stat-wards").textContent = structure.wards.length;
  $("stat-beds").textContent = structure.beds.length;
}

function showProgress(message, percent = 15) {
  $("template-progress").hidden = false;
  $("template-progress-text").textContent = message;
  $("template-progress-fill").style.width = percent + "%";
  $("template-status").textContent = message;
}

async function runSetup(isAutomatic = false) {
  if (busy) return;
  busy = true;
  const button = $("generate-default-structure");
  button.disabled = true;
  button.textContent = "Setting Up...";
  showProgress(isAutomatic
    ? "No existing structure found. Creating the hospital template automatically..."
    : "Checking existing records and adding only missing template items...", 20);

  try {
    const result = await ensureDefaultNursingStructure({ supabase, profile });
    renderStats(result.structure);
    $("template-progress-fill").style.width = "100%";
    $("template-progress-text").textContent = "Hospital structure setup completed.";
    $("template-status").textContent =
      result.totalTemplateBeds + " template beds · " +
      result.structure.floors.length + " floors · " +
      result.structure.departments.length + " departments";
    button.textContent = "Setup Completed";
    button.disabled = true;
    const a = result.added;
    setMessage(
      "Setup completed. Added: " + a.floors + " floors, " +
      a.departments + " departments, " + a.rooms + " rooms, " +
      a.wards + " wards / units and " + a.beds + " beds. " +
      "Existing records were reused and not overwritten.",
      "success"
    );
    document.dispatchEvent(new CustomEvent("nursync:structure-updated"));
  } catch (error) {
    console.error("Default hospital structure setup failed:", error);
    $("template-progress-fill").style.width = "0%";
    $("template-progress-text").textContent = "Setup stopped. You can retry; existing records will be reused.";
    $("template-status").textContent = "Setup needs attention";
    button.disabled = false;
    button.textContent = "Retry Hospital Setup";
    setMessage(error?.message || "Unable to complete the hospital structure setup.", "error");
  } finally {
    busy = false;
  }
}

async function initializeTemplate() {
  const session = await getSession();
  if (!session) return;
  profile = await getProfile(session);
  if (!canUseRolePolicy("nursing-structure.page.access", profile)) return;

  const structure = await getNursingStructure({ supabase, profile });
  renderStats(structure);

  const empty = !structure.floors.length &&
    !structure.departments.length &&
    !structure.rooms.length &&
    !structure.wards.length &&
    !structure.beds.length;

  const button = $("generate-default-structure");
  if (empty) {
    button.disabled = false;
    await runSetup(true);
    return;
  }

  const templateBeds = structure.beds.length;
  $("template-status").textContent =
    "Current hospital records loaded. Template target: " + DEFAULT_TEMPLATE_BED_COUNT + " beds.";
  button.disabled = false;
}

$("generate-default-structure").addEventListener("click", () => runSetup(false));

document.addEventListener("nursync:structure-updated", async () => {
  try {
    const structure = await getNursingStructure({ supabase, profile });
    renderStats(structure);
  } catch (error) {
    console.error("Unable to refresh hospital structure totals:", error);
  }
});

initializeTemplate().catch(error => {
  console.error("Hospital template initialization failed:", error);
  setMessage(error?.message || "Unable to load the hospital setup template.", "error");
  $("template-status").textContent = "Unable to check setup";
});
