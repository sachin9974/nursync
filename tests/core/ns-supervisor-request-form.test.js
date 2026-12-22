import test from "node:test";
import assert from "node:assert/strict";
import { buildNsDepartmentOptions } from "../../js/features/dashboard/ns-supervisor-request-form.js";

test("NS department choices include active named departments only", () => {
  assert.deepEqual(buildNsDepartmentOptions([
    { id: "d1", name: "Medical", is_active: true },
    { id: "d2", name: "Surgery", is_active: false },
    { id: "d3", name: "  ICU  ", is_active: true },
    { id: "d4", name: " ", is_active: true },
    null
  ]), [
    { value: "d1", label: "Medical" },
    { value: "d3", label: "ICU" }
  ]);
});

test("NS department choices safely handle empty or invalid data", () => {
  assert.deepEqual(buildNsDepartmentOptions(null), []);
  assert.deepEqual(buildNsDepartmentOptions([{ name: "Missing ID" }]), []);
});
