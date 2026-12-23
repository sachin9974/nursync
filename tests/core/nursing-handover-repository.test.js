import test from "node:test";
import assert from "node:assert/strict";
import { appendHandoverEvent, submitHandoverRecord } from "../../js/data/nursing-handover-repository.js";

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
\n\ntest("handover submission uses a draft-only compare-and-set update",async()=>{\n  const updates=[];\n  const supabase={from(table){const builder={select(){return this;},eq(column,value){if(table==="nursing_handovers")updates.push(["filter",column,value]);return this;},update(value){updates.push(["update",value]);return this;},maybeSingle:async()=>({data:{id:"handover-1"},error:null}),then(resolve,reject){return Promise.resolve({count:1,error:null}).then(resolve,reject);}};return builder;}};\n  const result=await submitHandoverRecord({supabase,hospitalId:"hospital-1",handoverId:"handover-1"});\n  assert.deepEqual(result,{id:"handover-1"});\n  assert.ok(updates.some(item=>item[0]==="filter"&&item[1]==="status"&&item[2]==="draft"));\n});\n