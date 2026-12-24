import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_HOSPITAL_FLOORS,
  DEFAULT_HOSPITAL_DEPARTMENTS,
  DEFAULT_HOSPITAL_WARDS,
  DEFAULT_TEMPLATE_BED_COUNT
} from "../../js/application/use-cases/nursing-structure-template.js";

test("default hospital template contains ten floors and twenty inpatient departments", () => {
  assert.equal(DEFAULT_HOSPITAL_FLOORS.length, 10);
  assert.equal(DEFAULT_HOSPITAL_DEPARTMENTS.length, 20);
  assert.equal(new Set(DEFAULT_HOSPITAL_DEPARTMENTS.map(item => item.name.toLowerCase())).size, 20);
});

test("default template includes ten general IPD wards and specialist care units", () => {
  assert.equal(DEFAULT_HOSPITAL_WARDS.filter(item => item.name.includes("Ward")).length >= 10, true);
  for (const name of [
    "High Dependency Unit (HDU)",
    "Intensive Care Unit (ICU)",
    "Obstetric HDU",
    "Obstetric ICU",
    "Special Newborn Care Unit (SNCU)",
    "Maternal & Newborn Care Unit (MNCU)",
    "Nutrition Rehabilitation Centre (NRC)",
    "Isolation Ward"
  ]) {
    assert.equal(DEFAULT_HOSPITAL_WARDS.some(item => item.name === name), true, name);
  }
});

test("IPHS-informed template keeps all bed categories within 500 total", () => {
  assert.equal(DEFAULT_TEMPLATE_BED_COUNT, 500);
  assert.equal(
    DEFAULT_HOSPITAL_WARDS.filter(item => item.bedCount > 0)
      .reduce((sum, item) => sum + item.bedCount, 0),
    500
  );
  assert.equal(DEFAULT_HOSPITAL_WARDS.find(item => item.name === "Isolation Ward").bedCount, 10);
});
