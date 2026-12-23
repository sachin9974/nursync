import test from "node:test";
import assert from "node:assert/strict";
import { appendHandoverEvent } from "../../js/data/nursing-handover-repository.js";

function fakeSupabase(result) {
  const calls = [];
  return {
    calls,
    from(table) {
      calls.push(["from", table]);
      return {
        async insert(payload) {
          calls.push(["insert", payload]);
          return result;
        }
      };
    }
  };
}

test("handover audit event repository writes the authenticated event payload", async () => {
  const supabase = fakeSupabase({ error: null });
  const result = await appendHandoverEvent({
    supabase,
    hospitalId: "hospital-1",
    actorId: "user-1",
    handoverId: "handover-1",
    eventType: "submitted",
    scopeType: "handover",
    eventData: { source: "test" }
  });
  assert.equal(result, true);
  assert.deepEqual(supabase.calls, [
    ["from", "nursing_handover_events"],
    ["insert", {
      handover_id: "handover-1",
      hospital_id: "hospital-1",
      actor_id: "user-1",
      event_type: "submitted",
      scope_type: "handover",
      target_id: null,
      event_data: { source: "test" }
    }]
  ]);
});

test("handover audit event repository propagates persistence failures", async () => {
  const failure = new Error("audit insert failed");
  const supabase = fakeSupabase({ error: failure });
  await assert.rejects(appendHandoverEvent({
    supabase,
    hospitalId: "hospital-1",
    actorId: "user-1",
    handoverId: "handover-1",
    eventType: "submitted"
  }), error => error === failure);
});
