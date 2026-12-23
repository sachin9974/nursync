import test from "node:test";
import assert from "node:assert/strict";
import { buildInchargeWardAssignmentChanges } from "../../js/features/dashboard/incharge-ward-assignment-utils.js";

test("assignment diff only activates new or previously inactive wards", () => {
  assert.deepEqual(buildInchargeWardAssignmentChanges([
    { ward_id: "w1", is_active: true },
    { ward_id: "w2", is_active: false },
    { ward_id: "w3", is_active: true }
  ], ["w1", "w2", "w4", "w4"]), {
    toActivate: ["w2", "w4"],
    toDeactivate: ["w3"]
  });
});

test("assignment diff handles empty and invalid input safely", () => {
  assert.deepEqual(buildInchargeWardAssignmentChanges(null, ["", null, "w1"]), {
    toActivate: ["w1"],
    toDeactivate: []
  });
  assert.deepEqual(buildInchargeWardAssignmentChanges([{ ward_id: "w1", is_active: true }], []), {
    toActivate: [],
    toDeactivate: ["w1"]
  });
});

test("already-active selected wards produce no unnecessary database writes", () => {
  assert.deepEqual(buildInchargeWardAssignmentChanges([
    { ward_id: "w1", is_active: true },
    { ward_id: "w2", is_active: true }
  ], ["w1", "w2"]), { toActivate: [], toDeactivate: [] });
});
