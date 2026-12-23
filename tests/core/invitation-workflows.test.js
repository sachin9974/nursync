import test from "node:test";
import assert from "node:assert/strict";
import { createInvitationWorkflows } from "../../js/application/use-cases/invitation-workflows.js";

test("invitation workflow validates token and delegates acceptance", async () => {
  const calls = [];
  const workflows = createInvitationWorkflows({
    repository: { acceptInvitation: async token => { calls.push(token); return { success: true, role: "staff_nurse" }; } }
  });
  assert.deepEqual(await workflows.acceptUserInvitation(" token-123 "), { success: true, role: "staff_nurse" });
  assert.deepEqual(calls, ["token-123"]);
});

test("invitation workflow rejects missing tokens and unsuccessful backend results", async () => {
  const workflows = createInvitationWorkflows({
    repository: { acceptInvitation: async () => ({ success: false, error: "Invitation expired." }) }
  });
  await assert.rejects(workflows.acceptUserInvitation(""), /token is missing/);
  await assert.rejects(workflows.acceptUserInvitation("token"), /Invitation expired/);
});

test("invitation workflow requires a repository adapter", () => {
  assert.throws(() => createInvitationWorkflows(), TypeError);
  assert.throws(() => createInvitationWorkflows({ repository: {} }), /repository is required/);
});
