import test from "node:test";
import assert from "node:assert/strict";
import { invokeNurSyncEdgeFunction } from "../../js/application/use-cases/invoke-edge-function.js";
import { createInvitationWorkflows } from "../../js/application/use-cases/invitation-workflows.js";

test("edge function gateway validates names and surfaces backend errors", async () => {
  let call;
  const supabase = {
    functions: {
      async invoke(name, args) {
        call = { name, args };
        return { data: { success: true }, error: null };
      }
    }
  };
  await invokeNurSyncEdgeFunction({
    supabase,
    functionName: "hr-list-employee-reservations",
    body: { hospital_id: "h1" }
  });
  assert.equal(call.name, "hr-list-employee-reservations");
  await assert.rejects(invokeNurSyncEdgeFunction({
    supabase,
    functionName: "unsafe function",
    body: {}
  }));
});

test("invitation acceptance validates token and trusted repository response", async () => {
  const received = [];
  const workflows = createInvitationWorkflows({
    repository: {
      async acceptInvitation(token) {
        received.push(token);
        return { success: true };
      }
    }
  });

  await assert.rejects(workflows.acceptUserInvitation(""));
  await workflows.acceptUserInvitation(" token-1 ");
  assert.deepEqual(received, ["token-1"]);

  const failingWorkflows = createInvitationWorkflows({
    repository: {
      async acceptInvitation() {
        return { success: false, error: "Invitation expired" };
      }
    }
  });
  await assert.rejects(failingWorkflows.acceptUserInvitation("token-2"), /Invitation expired/);
});
