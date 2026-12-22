// Nursing Superintendent: choose a real active department from the current hospital.
export function buildNsDepartmentOptions(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter(row => row && row.id && row.name && row.is_active !== false)
    .map(row => ({
      value: String(row.id),
      label: String(row.name).trim()
    }))
    .filter(option => option.label);
}

export function initializeNsSupervisorRequestForm({ supabase, profile, form }) {
  if (
    profile?.role !== "nursing_superintendent" ||
    !profile.hospital_id ||
    !form
  ) return;

  const select = form.querySelector("#sr-department");
  const submit = form.querySelector('button[type="submit"]');
  if (!select || !submit) return;

  const status = document.createElement("p");
  status.className = "form-message";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  select.insertAdjacentElement("afterend", status);

  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "secondary-button";
  retry.textContent = "Retry Department List";
  retry.hidden = true;
  status.insertAdjacentElement("afterend", retry);

  async function loadDepartments() {
    select.disabled = true;
    submit.disabled = true;
    retry.hidden = true;
    select.replaceChildren();
    const loading = document.createElement("option");
    loading.value = "";
    loading.textContent = "Loading hospital departments...";
    select.appendChild(loading);
    status.textContent = "Loading active departments for your hospital...";

    try {
      const { data, error } = await supabase
        .from("departments")
        .select("id, name, is_active")
        .eq("hospital_id", profile.hospital_id)
        .eq("is_active", true)
        .order("name");

      if (error) throw error;
      const options = buildNsDepartmentOptions(data);

      select.replaceChildren();
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = options.length
        ? "Select Department"
        : "No active departments available";
      select.appendChild(placeholder);

      options.forEach(item => {
        const option = document.createElement("option");
        option.value = item.value;
        option.textContent = item.label;
        select.appendChild(option);
      });

      if (options.length) {
        select.disabled = false;
        submit.disabled = false;
        status.textContent = "Select the department for this supervisor request.";
      } else {
        status.textContent = "No active departments found in this hospital. Add a department before submitting a supervisor request.";
      }
    } catch (error) {
      console.error("Loading NS supervisor departments failed:", error);
      select.replaceChildren();
      const unavailable = document.createElement("option");
      unavailable.value = "";
      unavailable.textContent = "Department list unavailable";
      select.appendChild(unavailable);
      status.textContent = "Could not load departments. Retry the department list before submitting.";
      retry.hidden = false;
    }
  }

  retry.addEventListener("click", loadDepartments);
  loadDepartments();
}
