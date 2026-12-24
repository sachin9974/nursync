import test from "node:test";
import assert from "node:assert/strict";
import { createEventBus, createModuleRegistry, createTenantContext } from "../assets/js/core/runtime.js";
import { ROLES, evaluatePolicy } from "../assets/js/security/policy.js";

test("event bus publishes and unsubscribes deterministically", () => {
  const bus=createEventBus(); let received=0;
  const stop=bus.subscribe("patient.admitted",()=>received++);
  bus.publish("patient.admitted",{patientId:"opaque-test-id"});
  stop(); bus.publish("patient.admitted",{patientId:"opaque-test-id"});
  assert.equal(received,1);
});

test("module registry rejects duplicate identifiers", () => {
  const registry=createModuleRegistry();
  registry.register({id:"patient-administration",initialize(){}});
  assert.equal(registry.list().length,1);
  assert.throws(()=>registry.register({id:"patient-administration",initialize(){}}),/Duplicate module/);
});

test("tenant context fails closed until a verified hospital is supplied", () => {
  const context=createTenantContext();
  assert.throws(()=>context.require(),/No verified hospital context/);
  context.set({hospitalId:"hospital-test"});
  assert.equal(context.require().hospitalId,"hospital-test");
  context.clear();
  assert.throws(()=>context.require(),/No verified hospital context/);
});

test("the role registry contains exactly the eight approved roles", () => {
  assert.equal(ROLES.length,8);
  assert.equal(new Set(ROLES).size,8);
});

test("Super Admin policy is aggregate-read only", () => {
  assert.equal(evaluatePolicy({role:"super_admin",permission:"hospital.aggregate.read",policy:{super_admin:["hospital.aggregate.read"]}}),true);
  assert.equal(evaluatePolicy({role:"super_admin",permission:"patient.read",policy:{super_admin:["patient.read"]}}),false);
  assert.equal(evaluatePolicy({role:"unknown_role",permission:"hospital.aggregate.read",policy:{}}),false);
});

test("ordinary roles require an explicit policy grant", () => {
  assert.equal(evaluatePolicy({role:"staff_nurse",permission:"attendance.self.read",policy:{}}),false);
  assert.equal(evaluatePolicy({role:"staff_nurse",permission:"attendance.self.read",policy:{staff_nurse:["attendance.self.read"]}}),true);
});
