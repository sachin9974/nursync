import test from "node:test";
import assert from "node:assert/strict";
import {
  searchMedicineCatalog,
  findMedicineCatalogMatches,
  getMedicationRiskClass,
  buildMedicineCatalogInfo,
  buildMedicineSearchOptionViewModels
} from "../../js/features/nursing-handover/medicine-utils.js";

const catalog = [
  { generic_name: "Paracetamol", drug_code: "PMBI-001", unit_size: "10 tablets", mrp_inr: 12 },
  { generic_name: "Amoxicillin", drug_code: "PMBI-002", unit_size: "10 capsules", mrp_inr: 35 },
  { generic_name: "Paracetamol Oral Solution", drug_code: "PMBI-003", unit_size: "60 ml", mrp_inr: 22 }
];

test("medicine search matches generic names and PMBI codes case-insensitively", () => {
  assert.deepEqual(searchMedicineCatalog(catalog, "PARA").map(x => x.drug_code), ["PMBI-001", "PMBI-003"]);
  assert.deepEqual(searchMedicineCatalog(catalog, "pmbi-002").map(x => x.generic_name), ["Amoxicillin"]);
  assert.deepEqual(searchMedicineCatalog(catalog, "  ").length, 0);
});

test("medicine search respects result limit", () => {
  assert.equal(searchMedicineCatalog(catalog, "par", 1).length, 1);
});

test("selected medicine matching prefers exact code and generic-name pair", () => {
  assert.deepEqual(
    findMedicineCatalogMatches(catalog, { value: "Paracetamol", selectedDrugCode: "PMBI-001" }).map(x => x.drug_code),
    ["PMBI-001"]
  );
  assert.deepEqual(
    findMedicineCatalogMatches(catalog, { value: "Paracetamol" }).map(x => x.drug_code),
    ["PMBI-001"]
  );
  assert.equal(findMedicineCatalogMatches(catalog, { value: "" }).length, 0);
});

test("medication risk maps critical to high styling and ignores unknown values", () => {
  assert.equal(getMedicationRiskClass("high"), "risk-value-high");
  assert.equal(getMedicationRiskClass("medium"), "risk-value-medium");
  assert.equal(getMedicationRiskClass("low"), "risk-value-low");
  assert.equal(getMedicationRiskClass("critical"), "risk-value-high");
  assert.equal(getMedicationRiskClass(""), "");
});

test("medicine catalog info formats empty, custom, and matched entries", () => {
  assert.equal(buildMedicineCatalogInfo(catalog, ""), "Search by generic medicine name or PMBI drug code. If not listed, type a custom medicine name.");
  assert.match(buildMedicineCatalogInfo(catalog, "Unknown drug"), /^Custom medicine entry/);
  assert.equal(buildMedicineCatalogInfo(catalog, "Paracetamol", "PMBI-001"), "PMBI code: PMBI-001 · Pack: 10 tablets · MRP: ₹12.00");
});

test("medicine search option view models retain catalog item and display metadata", () => {
  const rows = buildMedicineSearchOptionViewModels(catalog, "par");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].item.drug_code, "PMBI-001");
  assert.equal(rows[0].name, "Paracetamol");
  assert.equal(rows[0].meta, "PMBI code: PMBI-001 · Pack: 10 tablets · MRP: ₹12.00");
});
