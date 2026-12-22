const SECTION_LABELS = {
  vitals_assessment: "Vitals & Nursing Assessment",
  sbar: "SBAR",
  medication: "Medication Handover",
  iv_fluids: "IV Fluids & Infusions",
  transfusion: "Blood Transfusion",
  lines_tubes_drains: "Lines, Tubes & Drains",
  patient_safety: "Patient Safety & Investigations",
  pending_tasks: "Pending Nursing Tasks"
};

export function renderClinicalData(target, data, { addText, dueCountdownFields, updateDueCountdown }) {
  Object.entries(data || {}).forEach(([sectionKey, fields]) => {
    if (!fields || typeof fields !== "object") return;
    const values = Object.entries(fields).filter(([, value]) => value !== "" && value !== null && value !== undefined && value !== false);
    if (!values.length) return;
    const group = document.createElement("div");
    group.className = "handover-clinical-summary";
    addText(group, "h4", "", SECTION_LABELS[sectionKey] || sectionKey.replaceAll("_", " "));
    values.forEach(([key, value]) => {
      const row = document.createElement("p");
      const label = key.replaceAll("_", " ");
      if (key.includes("risk_category") && typeof value === "string") {
        addText(row, "strong", "", `${label}: `);
        const risk = document.createElement("span");
        const normalized = value.toLowerCase();
        risk.className = normalized.includes("high") ? "risk-high" : normalized.includes("medium") ? "risk-medium" : normalized.includes("low") ? "risk-low" : "";
        risk.textContent = value;
        row.appendChild(risk);
      } else {
        row.textContent = `${label}: ${typeof value === "boolean" ? "Yes" : String(value)}`;
      }
      group.appendChild(row);
      if (dueCountdownFields.has(key)) {
        const timer = document.createElement("span");
        timer.className = "handover-due-countdown";
        timer.dataset.dueCountdown = String(value);
        group.appendChild(timer);
        updateDueCountdown(timer);
      }
    });
    target.appendChild(group);
  });
}
