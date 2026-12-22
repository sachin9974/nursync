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
