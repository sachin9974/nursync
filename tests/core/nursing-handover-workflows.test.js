import test from "node:test";import assert from "node:assert/strict";import {getOrCreateStaffDraftHandover,submitStaffHandover,getIncomingHandoverDetails} from "../../js/application/use-cases/nursing-handover-workflows.js";
const profile=(role="staff_nurse")=>({id:"u1",role,is_active:true,hospital_id:"h1"});
test("only Staff Nurse may create or submit a handover",async()=>{let calls=0;const supabase={from(){calls++;}};await assert.rejects(getOrCreateStaffDraftHandover({supabase,profile:profile("super_admin"),wardId:"w1",today:"2026-12-22",staffId:"s1"}));await assert.rejects(submitStaffHandover({supabase,profile:profile("ward_incharge"),handoverId:"ho1"}));assert.equal(calls,0);});
test("incoming handover detail is rejected across hospital boundaries",async()=>{const supabase={from(table){return {select(){return this;},eq(){return this;},order(){return this;},single(){return Promise.resolve({data:{hospital_id:"h2"},error:null});},then(resolve,reject){return Promise.resolve({data:[],error:null}).then(resolve,reject);},maybeSingle(){return Promise.resolve({data:table==="nursing_staff"?{id:"staff-1",employment_status:"active",ward_id:"w1"}:null,error:null});}};}};await assert.rejects(getIncomingHandoverDetails({supabase,profile:profile(),handoverId:"ho2"}),/another hospital/);});


import {
  getIncomingHandovers,
  getHandoverHistory,
  updateLeaderHandoverAlert
} from "../../js/application/use-cases/nursing-handover-workflows.js";

const scopedProfile = (role, overrides = {}) => ({
  id: "profile-1", hospital_id: "hospital-a", role, is_active: true, ...overrides
});

test("incoming handovers are restricted to active Staff Nurses", async () => {
  const supabase = { from() { throw new Error("Repository must not be reached"); } };
  for (const role of ["super_admin", "hospital_admin", "hr_manager", "nursing_superintendent", "deputy_superintendent", "assistant_nursing_superintendent", "ward_incharge"]) {
    await assert.rejects(getIncomingHandovers({ supabase, profile: scopedProfile(role), wardId: "ward-a", today: "2026-12-22", staffId: "staff-a" }), /(?:Only Staff Nurse|cannot access nursing handover workflows)/);
  }
});

test("handover history denies Super Admin and HR Manager", async () => {
  const supabase = { from() { throw new Error("Repository must not be reached"); } };
  for (const role of ["super_admin", "hr_manager"]) {
    await assert.rejects(getHandoverHistory({ supabase, profile: scopedProfile(role) }), /cannot view hospital handover history/);
  }
});

test("leader alert management denies Hospital Admin and non-leader roles", async () => {
  const supabase = { from() { throw new Error("Repository must not be reached"); } };
  for (const role of ["super_admin", "hospital_admin", "hr_manager", "staff_nurse"]) {
    await assert.rejects(updateLeaderHandoverAlert({ supabase, profile: scopedProfile(role), alertId: "alert-a", status: "acknowledged" }), /cannot manage leader handover alerts/);
  }
});

test("leader alert updates always apply the active profile hospital filter", async () => {
  const filters = [];
  const builder = { update() { return this; }, eq(column, value) { filters.push([column, value]); return this; } };
  const supabase = { from(table) { assert.equal(table, "nursing_handover_alerts"); return builder; } };
  await updateLeaderHandoverAlert({ supabase, profile: scopedProfile("nursing_superintendent"), alertId: "alert-a", status: "acknowledged" });
  assert.deepEqual(filters, [["id", "alert-a"], ["hospital_id", "hospital-a"]]);
});

test("inactive leadership profiles cannot update handover alerts", async () => {
  const supabase = { from() { throw new Error("Repository must not be reached"); } };
  await assert.rejects(updateLeaderHandoverAlert({ supabase, profile: scopedProfile("nursing_superintendent", { is_active: false }), alertId: "alert-a", status: "acknowledged" }), /cannot manage leader handover alerts/);
});


import { fetchLeaderHandoverAlerts } from "../../js/data/nursing-handover-repository.js";

test("leader alert event history is explicitly filtered by hospital", async () => {
  const calls = [];
  const supabase = {
    from(table) {
      const filters = [];
      const rows = table === "nursing_handover_alerts"
        ? [{ id: "alert-a", handover_id: "handover-a" }]
        : [{ id: "event-a" }];
      const builder = {
        select() { return this; },
        eq(column, value) { filters.push(["eq", column, value]); return this; },
        neq(column, value) { filters.push(["neq", column, value]); return this; },
        in(column, value) { filters.push(["in", column, value]); return this; },
        order() { return this; },
        limit() { return this; },
        then(resolve, reject) {
          calls.push({ table, filters });
          return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        }
      };
      return builder;
    }
  };
  await fetchLeaderHandoverAlerts({ supabase, hospitalId: "hospital-a" });
  const eventQuery = calls.find(call => call.table === "nursing_handover_events");
  assert.ok(eventQuery);
  assert.ok(eventQuery.filters.some(([kind, column, value]) => kind === "eq" && column === "hospital_id" && value === "hospital-a"));
});

import {recordHandoverEvent,saveStaffPatientHandover,saveStaffWardHandover} from "../../js/application/use-cases/nursing-handover-workflows.js";
test("handover event always uses authenticated tenant and actor even if caller supplies overrides",async()=>{let inserted;const supabase={from(table){return {insert(payload){inserted={table,payload};return Promise.resolve({error:null});}};}};await recordHandoverEvent({supabase,profile:profile(),hospitalId:"h2",actorId:"forged-user",handoverId:"ho1",eventType:"updated"});assert.equal(inserted.payload.hospital_id,"h1");assert.equal(inserted.payload.actor_id,"u1");});
test("patient and ward handover saves cannot override the authenticated hospital and require an owned draft",async()=>{const inserts=[];const supabase={from(table){return {select(){return this;},eq(){return this;},maybeSingle:async()=>({data:table==="nursing_staff"?{id:"staff-1",employment_status:"active"}:table==="nursing_handovers"?{id:"ho1",status:"draft"}:null,error:null}),insert(payload){inserts.push({table,payload});return {select(){return this;},single:async()=>({data:{id:"row1"},error:null})};}};}};await saveStaffPatientHandover({supabase,profile:profile(),hospitalId:"h2",handoverId:"ho1",admissionId:"a1",patientSnapshot:{},clinicalData:{}});await saveStaffWardHandover({supabase,profile:profile(),hospitalId:"h2",handoverId:"ho1",wardData:{}});assert.equal(inserts[0].payload.hospital_id,"h1");assert.equal(inserts[1].payload.hospital_id,"h1");});
test("Staff Nurse cannot edit another staff member's handover draft",async()=>{let writes=0;const supabase={from(table){return {select(){return this;},eq(){return this;},maybeSingle:async()=>({data:table==="nursing_staff"?{id:"own-staff",employment_status:"active"}:null,error:null}),insert(){writes++;return {error:null};}};}};await assert.rejects(saveStaffPatientHandover({supabase,profile:profile(),handoverId:"foreign-draft",admissionId:"a1",patientSnapshot:{},clinicalData:{}}),/Only your own draft handover/);assert.equal(writes,0);});

import {acknowledgeIncomingHandover} from "../../js/application/use-cases/nursing-handover-workflows.js";
function acknowledgementMock({outgoing="other-staff",patients=[{id:"patient-row-1"}],status="submitted"}={}) {
  const writes=[];
  const rows={
    nursing_staff:{id:"linked-staff-1",employment_status:"active",ward_id:"ward-a"},
    nursing_handovers:{id:"handover-1",hospital_id:"hospital-a",ward_id:"ward-a",handover_date:"2026-12-22",status,outgoing_staff_id:outgoing},
    nursing_handover_patients:patients,
    nursing_handover_ward:null,
    nursing_handover_acknowledgements:[],
    nursing_handover_events:[]
  };
  const supabase={from(table){let filters=[];const builder={
    select(){return this;},eq(k,v){filters.push([k,v]);return this;},or(){return this;},limit(){return this;},order(){return this;},
    maybeSingle:async()=>({data:rows[table]??null,error:null}),
    single:async()=>({data:rows[table]??null,error:null}),
    insert(payload){writes.push({table,payload});return Promise.resolve({error:null});},
    update(){return this;},
    then(resolve,reject){return Promise.resolve({data:rows[table]||[],error:null}).then(resolve,reject);}
  };return builder;},rpc(name,args){writes.push({rpc:name,args});return Promise.resolve({data:"partially_acknowledged",error:null});}};
  return {supabase,writes};
}
test("handover acknowledgement rejects self-acknowledgement",async()=>{
  const {supabase,writes}=acknowledgementMock({outgoing:"linked-staff-1"});
  await assert.rejects(acknowledgeIncomingHandover({supabase,profile:scopedProfile("staff_nurse"),handoverId:"handover-1",scopeType:"ward",readBack:"Read and understood"}),/cannot acknowledge your own outgoing handover/);
  assert.equal(writes.length,0);
});
test("handover acknowledgement rejects a patient row outside the incoming handover",async()=>{
  const {supabase,writes}=acknowledgementMock();
  await assert.rejects(acknowledgeIncomingHandover({supabase,profile:scopedProfile("staff_nurse"),handoverId:"handover-1",scopeType:"patient",patientId:"foreign-row",readBack:"Read and understood"}),/must reference a patient in this handover/);
  assert.equal(writes.length,0);
});
test("handover acknowledgement rejects drafts and other non-incoming statuses",async()=>{
  const {supabase,writes}=acknowledgementMock({status:"draft"});
  await assert.rejects(acknowledgeIncomingHandover({supabase,profile:scopedProfile("staff_nurse"),handoverId:"handover-1",scopeType:"ward",readBack:"Read and understood"}),/Only submitted incoming handovers/);
  assert.equal(writes.length,0);
});

test("valid patient acknowledgement uses the atomic RPC and derives identity from session",async()=>{
  const {supabase,writes}=acknowledgementMock();
  const result=await acknowledgeIncomingHandover({supabase,profile:scopedProfile("staff_nurse"),handoverId:"handover-1",scopeType:"patient",patientId:"patient-row-1",readBack:"Read and understood"});
  assert.equal(result,"partially_acknowledged");
  assert.equal(writes.length,1);
  assert.equal(writes[0].rpc,"nms_acknowledge_nursing_handover");
  assert.deepEqual(writes[0].args,{p_handover_id:"handover-1",p_scope_type:"patient",p_handover_patient_id:"patient-row-1",p_read_back:"Read and understood"});
});


test("Staff Nurse history is limited to the linked staff member",async()=>{
  const calls=[];
  const staff={id:"staff-a",employment_status:"active",ward_id:"ward-a",full_name:"Nurse A",employee_id:"NUR-1"};
  const supabase={from(table){const builder={select(){return this;},eq(column,value){calls.push([table,"eq",column,value]);return this;},or(value){calls.push([table,"or",value]);return this;},order(){return this;},limit(){return this;},in(){return this;},maybeSingle:async()=>({data:staff,error:null}),then(resolve,reject){const data=table==="nursing_handovers"?[{id:"handover-a",outgoing_staff_id:"staff-a",handover_date:"2026-12-22",status:"submitted"}]:[];return Promise.resolve({data,error:null}).then(resolve,reject);}};return builder;}};
  const result=await getHandoverHistory({supabase,profile:scopedProfile("staff_nurse")});
  assert.equal(result.handovers.length,1);
  assert.deepEqual(result.staff,[staff]);
  assert.ok(calls.some(call=>call[0]==="nursing_handovers"&&call[1]==="or"&&call[2].includes("outgoing_staff_id.eq.staff-a")));
  assert.ok(calls.some(call=>call[0]==="nursing_staff"&&call[1]==="eq"&&call[2]==="hospital_id"&&call[3]==="hospital-a"));
  assert.ok(calls.some(call=>call[0]==="nursing_staff"&&call[1]==="eq"&&call[2]==="user_id"&&call[3]==="profile-1"));
});
