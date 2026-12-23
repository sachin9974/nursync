import test from "node:test";
import assert from "node:assert/strict";
import { createDurableWorkflowEngine } from "../../js/application/workflows/durable-workflow-engine.js";

function testStore(initialState = "draft") {
  const workflows = new Map([["tenant-a:nursing_handover:handover-1",{tenantId:"tenant-a",state:initialState}]]);
  const receipts = new Map();
  const outbox = [];
  return {
    workflows, receipts, outbox,
    async withTransaction(callback) {
      // Test-only transactional fake. Production must use a database transaction.
      const tx = {
        async findCommandByIdempotencyKey({tenantId,idempotencyKey}) {
          return receipts.get(tenantId+":"+idempotencyKey) ?? null;
        },
        async lockWorkflow({tenantId,workflowType,workflowId}) {
          return workflows.get(tenantId+":"+workflowType+":"+workflowId) ?? null;
        },
        async updateWorkflowState({tenantId,workflowType,workflowId,expectedState,nextState}) {
          const key=tenantId+":"+workflowType+":"+workflowId;
          const row=workflows.get(key);
          if(!row||row.state!==expectedState)return false;
          workflows.set(key,{...row,state:nextState});
          return true;
        },
        async insertCommandReceipt(receipt) {
          const key=receipt.tenantId+":"+receipt.idempotencyKey;
          if(receipts.has(key))throw new Error("duplicate idempotency key");
          receipts.set(key,receipt);
        },
        async insertOutboxEvent(event) { outbox.push(event); }
      };
      return callback(tx);
    }
  };
}

const command = {
  workflowType:"nursing_handover",workflowId:"handover-1",commandId:"cmd-1",
  idempotencyKey:"idem-1",tenantId:"tenant-a",actorId:"nurse-1",
  fromState:"draft",toState:"submitted",payload:{source:"test"}
};

test("durable engine atomically applies a state change and outbox record",async()=>{
  const store=testStore();
  const engine=createDurableWorkflowEngine({store,now:()=>"2026-12-22T12:00:00.000Z"});
  const result=await engine.execute(command);
  assert.equal(result.status,"applied");
  assert.equal(store.workflows.get("tenant-a:nursing_handover:handover-1").state,"submitted");
  assert.equal(store.receipts.size,1);
  assert.equal(store.outbox.length,1);
});

test("durable engine returns the stored result for an idempotent replay",async()=>{
  const store=testStore();
  const engine=createDurableWorkflowEngine({store,now:()=>"2026-12-22T12:00:00.000Z"});
  const first=await engine.execute(command);
  const second=await engine.execute(command);
  assert.equal(first.status,"applied");
  assert.equal(second.status,"duplicate");
  assert.deepEqual(second.result,first.result);
  assert.equal(store.outbox.length,1);
});

test("durable engine rejects stale state and tenant-crossing workflow lookup",async()=>{
  const store=testStore("submitted");
  const engine=createDurableWorkflowEngine({store});
  await assert.rejects(engine.execute(command),/state changed/);
  const crossTenant={...command,commandId:"cmd-2",idempotencyKey:"idem-2",tenantId:"tenant-b"};
  await assert.rejects(engine.execute(crossTenant),/not found/);
});

test("durable engine requires a transactional store",()=>{
  assert.throws(()=>createDurableWorkflowEngine({store:{}}),/transactional workflow store/);
});
