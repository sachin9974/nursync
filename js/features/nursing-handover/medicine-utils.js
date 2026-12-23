export function searchMedicineCatalog(catalog, query, limit = 15) {
  const normalized = String(query || "").trim().toLocaleLowerCase();
  if (!normalized) return [];
  return (catalog || []).filter(item =>
    String(item.generic_name || "").toLocaleLowerCase().includes(normalized) ||
    String(item.drug_code || "").toLocaleLowerCase().includes(normalized)
  ).slice(0, limit);
}

export function findMedicineCatalogMatches(catalog, { value, selectedDrugCode = "" }) {
  const normalized = String(value || "").trim();
  if (!normalized) return [];
  return selectedDrugCode
    ? (catalog || []).filter(item => String(item.drug_code) === String(selectedDrugCode) && item.generic_name === normalized)
    : (catalog || []).filter(item => item.generic_name === normalized);
}

export function getMedicationRiskClass(value) {
  if (["high", "medium", "low"].includes(value)) return `risk-value-${value}`;
  if (value === "critical") return "risk-value-high";
  return "";
}

export function buildMedicineCatalogInfo(catalog, value, selectedDrugCode = "") {
  const normalized = String(value || "").trim();
  if (!normalized) return "Search by generic medicine name or PMBI drug code. If not listed, type a custom medicine name.";
  const matches = findMedicineCatalogMatches(catalog, { value: normalized, selectedDrugCode });
  if (!matches.length) return "Custom medicine entry — verify exact generic name, strength and formulation against the current prescription/MAR.";
  return matches.map(item =>
    `PMBI code: ${item.drug_code} · Pack: ${item.unit_size} · MRP: ₹${Number(item.mrp_inr).toFixed(2)}`
  ).join(" | ");
}

export function buildMedicineSearchOptionViewModels(catalog, query, limit = 15) {
  return searchMedicineCatalog(catalog, query, limit).map(item => ({
    item,
    name: item.generic_name,
    meta: `PMBI code: ${item.drug_code} · Pack: ${item.unit_size} · MRP: ₹${Number(item.mrp_inr).toFixed(2)}`
  }));
}
