import test from "node:test";
import assert from "node:assert/strict";
import { buildNsDepartmentOptions, buildNsSupervisorRequestRows } from "../../js/features/dashboard/ns-assistant-nursing-superintendent-request-form.js";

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

test("NS assistant nursing superintendent request history maps statuses and keeps only display-safe fields", () => {
  assert.deepEqual(buildNsSupervisorRequestRows([{
    request_id: "r1",
    full_name: "Asha Patel",
    email: "asha@example.com",
    requested_department: "Medical",
    request_reason: "Ward coverage needed",
    decision_reason: "Approved by Hospital Admin",
    request_status: "approved",
    created_at: "2026-12-22T01:00:00Z"
  }]), [{
    id: "r1",
    name: "Asha Patel",
    email: "asha@example.com",
    department: "Medical",
    reason: "Ward coverage needed",
    decision: "Approved by Hospital Admin",
    createdAt: "2026-12-22T01:00:00Z",
    reviewedAt: null,
    status: "Approved"
  }]);
  assert.deepEqual(buildNsSupervisorRequestRows(null), []);
});
