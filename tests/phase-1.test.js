import test from "node:test";
import assert from "node:assert/strict";
import { createContainer } from "../assets/js/core/container.js";
import { createEventBus, createDomainEvent } from "../assets/js/core/event-bus.js";
import { createModuleRegistry } from "../assets/js/core/module-registry.js";
import { createPluginHost } from "../assets/js/core/plugin-host.js";
import { createWorkflowEngine } from "../assets/js/core/workflow-engine.js";
import { MODULES } from "../assets/js/modules/manifest.js";

test("dependency container supports singleton, transient, and sealing",()=>{
 const c=createContainer();let count=0;c.register("singleton",()=>({id:++count}));c.register("transient",()=>({id:++count}),{lifetime:"transient"});
 assert.equal(c.resolve("singleton"),c.resolve("singleton"));assert.notEqual(c.resolve("transient"),c.resolve("transient"));c.seal();assert.throws(()=>c.register("late",()=>1),/sealed/);assert.throws(()=>c.resolve("missing"),/not registered/);
});

test("domain events require a tenant-scoped versioned envelope",async()=>{
 const bus=createEventBus();let seen;bus.subscribe("patient.admitted",event=>{seen=event});
 const event=createDomainEvent({type:"patient.admitted",tenantId:"hospital-a",actorId:"user-a",correlationId:"corr-a",eventId:"evt-a",payload:{admissionId:"adm-a"}});
 await bus.publish(event);assert.equal(seen.version,1);assert.equal(seen.tenantId,"hospital-a");await assert.rejects(()=>bus.publish({type:"bad"}),/Invalid versioned/);
});

test("module registry resolves dependency order and stops in reverse",async()=>{
 const sequence=[];const registry=createModuleRegistry();
 registry.register({id:"core",initialize:async()=>{sequence.push("start-core");return async()=>sequence.push("stop-core")}});
 registry.register({id:"ward",dependencies:["core"],initialize:async()=>{sequence.push("start-ward");return async()=>sequence.push("stop-ward")}});
 await registry.initializeAll();assert.deepEqual(sequence,["start-core","start-ward"]);await registry.stopAll();assert.deepEqual(sequence,["start-core","start-ward","stop-ward","stop-core"]);
});

test("module registry rejects missing dependencies and circular dependencies",()=>{
 const missing=createModuleRegistry();missing.register({id:"ward",dependencies:["core"],initialize(){}});assert.rejects(()=>missing.initializeAll(),/Missing module dependency/);
 const cycle=createModuleRegistry();cycle.register({id:"a",dependencies:["b"],initialize(){}});cycle.register({id:"b",dependencies:["a"],initialize(){}});assert.rejects(()=>cycle.initializeAll(),/Circular module dependency/);
});

test("module initialization failure rolls back already-started modules",async()=>{
 const calls=[];const registry=createModuleRegistry();registry.register({id:"first",initialize:async()=>{calls.push("start");return async()=>calls.push("rollback")}});registry.register({id:"second",dependencies:["first"],initialize:async()=>{throw new Error("boom")}});
 await assert.rejects(()=>registry.initializeAll(),/boom/);assert.deepEqual(calls,["start","rollback"]);assert.equal(registry.get("first").state,"stopped");
});

test("plugin host enforces capability allow-list and dependent-first deactivation",async()=>{
 const host=createPluginHost({allowedCapabilities:["read:ward"]});const calls=[];
 host.register({id:"base",capabilities:["read:ward"],activate:async()=>{calls.push("base-on");return async()=>calls.push("base-off")}});
 host.register({id:"extension",dependencies:["base"],capabilities:[],activate:async()=>{calls.push("extension-on");return async()=>calls.push("extension-off")}});
 assert.throws(()=>host.register({id:"unsafe",capabilities:["write:patient"],activate(){}}),/not approved/);
 await host.activate("base");await host.activate("extension");await assert.rejects(()=>host.deactivate("base"),/dependent plugin/);await host.deactivate("extension");await host.deactivate("base");assert.deepEqual(calls,["base-on","extension-on","extension-off","base-off"]);
});

test("plugin host rejects activation before dependencies are active",async()=>{
 const host=createPluginHost();host.register({id:"dependent",dependencies:["missing"],activate(){}});await assert.rejects(()=>host.activate("dependent"),/dependency is not active/);
});

test("workflow engine checks tenant, authorization, guard and reason before transition",async()=>{
 const audit=[];const engine=createWorkflowEngine({definitions:new Map(),authorize:({actorId,tenantId})=>actorId==="approver"&&tenantId==="hospital-a",audit:async record=>audit.push(record)});
 engine.register({type:"approval",initial:"pending",states:["pending","approved","rejected"],transitions:[
  {from:"pending",action:"approve",to:"approved",permission:"approval.approve",guard:({metadata})=>metadata.documentsVerified===true},
  {from:"pending",action:"reject",to:"rejected",permission:"approval.reject",reasonRequired:true}
 ]});
 engine.create("approval",{id:"req-1",tenantId:"hospital-a",actorId:"requester"});
 await assert.rejects(()=>engine.transition("req-1","approve",{actorId:"approver",tenantId:"hospital-b",metadata:{documentsVerified:true}}),/tenant mismatch/);
 await assert.rejects(()=>engine.transition("req-1","approve",{actorId:"approver",tenantId:"hospital-a",metadata:{documentsVerified:false}}),/precondition failed/);
 await assert.rejects(()=>engine.transition("req-1","reject",{actorId:"approver",tenantId:"hospital-a"}),/reason is required/);
 const approved=await engine.transition("req-1","approve",{actorId:"approver",tenantId:"hospital-a",metadata:{documentsVerified:true}});
 assert.equal(approved.state,"approved");assert.equal(approved.version,1);assert.equal(audit.length,1);
});

test("twelve business modules have unique IDs and valid declared dependencies",()=>{
 assert.equal(MODULES.length,12);const ids=new Set(MODULES.map(m=>m.id));assert.equal(ids.size,12);for(const module of MODULES)for(const dep of module.dependencies)assert.ok(ids.has(dep),module.id+" missing dependency "+dep);
});
