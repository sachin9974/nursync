import test from "node:test";
import assert from "node:assert/strict";
import {handleClinicalRoute} from "../src/clinical-routes.js";

function responseSink(){return {status:0,body:null,writeHead(status){this.status=status;},end(body){this.body=JSON.parse(body);}};}
function poolRecorder(rows=[{id:"row-1"}]){const calls=[];return {calls,pool:{async query(sql,params){calls.push({sql,params});return {rows,rowCount:rows.length};}}};}

test("staff nurse attendance history is limited to the authenticated user",async()=>{
 const {calls,pool}=poolRecorder();const response=responseSink();
 const handled=await handleClinicalRoute({request:{method:"GET"},response,user:{id:"nurse-1",hospital_id:"hospital-1",role:"staff_nurse"},pool,pathname:"/api/v1/attendance"});
 assert.equal(handled,true);assert.equal(response.status,200);assert.match(calls[0].sql,/a\.user_id=\$2/);assert.deepEqual(calls[0].params,["hospital-1","nurse-1"]);
});

test("ward incharge attendance history is restricted to active assigned wards",async()=>{
 const {calls,pool}=poolRecorder();const response=responseSink();
 await handleClinicalRoute({request:{method:"GET"},response,user:{id:"incharge-1",hospital_id:"hospital-1",role:"ward_incharge"},pool,pathname:"/api/v1/attendance"});
 assert.match(calls[0].sql,/staff_ward_assignments/);assert.match(calls[0].sql,/s\.ended_at IS NULL/);assert.deepEqual(calls[0].params,["hospital-1","incharge-1"]);
});

test("staff nurse ward assignment listing returns only own active assignment",async()=>{
 const {calls,pool}=poolRecorder();const response=responseSink();
 await handleClinicalRoute({request:{method:"GET"},response,user:{id:"nurse-2",hospital_id:"hospital-1",role:"staff_nurse"},pool,pathname:"/api/v1/ward-assignments"});
 assert.match(calls[0].sql,/a\.user_id=\$2/);assert.match(calls[0].sql,/a\.ended_at IS NULL/);assert.deepEqual(calls[0].params,["hospital-1","nurse-2"]);
});

test("staff nurse patient assignment listing is restricted to assigned patients",async()=>{
 const {calls,pool}=poolRecorder();const response=responseSink();
 await handleClinicalRoute({request:{method:"GET"},response,user:{id:"nurse-3",hospital_id:"hospital-1",role:"staff_nurse"},pool,pathname:"/api/v1/patient-assignments"});
 assert.match(calls[0].sql,/a\.assigned_staff_user_id=\$2/);assert.deepEqual(calls[0].params,["hospital-1","nurse-3"]);
});

test("staff nurse can list acknowledgements only for a handover in their assigned ward",async()=>{
 const calls=[];const pool={async query(sql,params){calls.push({sql,params});return {rows:[{id:"handover-1"}],rowCount:1};}};
 const response=responseSink();
 await handleClinicalRoute({request:{method:"GET"},response,user:{id:"nurse-4",hospital_id:"hospital-1",role:"staff_nurse"},pool,pathname:"/api/v1/handovers/11111111-1111-4111-8111-111111111111/acknowledgements"});
 assert.equal(calls.length,2);assert.match(calls[0].sql,/staff_ward_assignments/);assert.deepEqual(calls[0].params,["11111111-1111-4111-8111-111111111111","hospital-1","nurse-4"]);assert.equal(response.status,200);
});

test("Super Admin cannot access record-level attendance endpoint",async()=>{
 const response=responseSink();await assert.rejects(()=>handleClinicalRoute({request:{method:"GET"},response,user:{id:"super-1",hospital_id:"hospital-1",role:"super_admin"},pool:{},pathname:"/api/v1/attendance"}),{status:403});
});

test("Hospital Admin can read local patient directory while HR cannot",async()=>{
 const pool={async query(){return {rows:[],rowCount:0};}};const response=responseSink();
 await handleClinicalRoute({request:{method:"GET"},response,user:{id:"ha-1",hospital_id:"hospital-1",role:"hospital_admin"},pool,pathname:"/api/v1/patients"});
 assert.equal(response.status,200);
 await assert.rejects(()=>handleClinicalRoute({request:{method:"GET"},response:responseSink(),user:{id:"hr-1",hospital_id:"hospital-1",role:"hr_manager"},pool,pathname:"/api/v1/patients"}),{status:403});
});

test("Ward Incharge staff directory is constrained to their assigned ward and Staff Nurse role",async()=>{
 const calls=[];const pool={async query(sql,params){calls.push({sql,params});return {rows:[],rowCount:0};}};const response=responseSink();
 await handleClinicalRoute({request:{method:"GET",url:"/api/v1/staff"},response,user:{id:"wi-1",hospital_id:"hospital-1",role:"ward_incharge"},pool,pathname:"/api/v1/staff"});
 assert.match(calls[0].sql,/own\.ward_id=swa\.ward_id/);assert.match(calls[0].sql,/u\.role='staff_nurse'/);assert.deepEqual(calls[0].params,["hospital-1","wi-1"]);
});

test("department creation rolls back if its audit event cannot be persisted",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql){calls.push(sql);if(sql.startsWith("INSERT INTO departments"))return {rows:[{id:"dept-1",name:"Medicine"}],rowCount:1};if(sql.startsWith("INSERT INTO audit_events"))throw Error("audit unavailable");return {rows:[],rowCount:1};},release(){}};}};
 const request={method:"POST",async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify({name:"Medicine"}));}};
 await assert.rejects(()=>handleClinicalRoute({request,response:responseSink(),user:{id:"ha-1",hospital_id:"hospital-1",role:"hospital_admin"},pool,pathname:"/api/v1/departments"}),/audit unavailable/);
 assert.ok(calls.includes("BEGIN"));assert.ok(calls.includes("ROLLBACK"));assert.ok(!calls.includes("COMMIT"));
});

test("Staff Nurse ward directory is limited to the active assigned ward",async()=>{
 const calls=[];const pool={async query(sql,params){calls.push({sql,params});return {rows:[],rowCount:0};}};const response=responseSink();
 await handleClinicalRoute({request:{method:"GET"},response,user:{id:"nurse-1",hospital_id:"hospital-1",role:"staff_nurse"},pool,pathname:"/api/v1/wards"});
 assert.match(calls[0].sql,/staff_ward_assignments/);assert.deepEqual(calls[0].params,["hospital-1","nurse-1"]);
});

test("Staff Nurse bed directory is limited to the active assigned ward",async()=>{
 const calls=[];const pool={async query(sql,params){calls.push({sql,params});return {rows:[],rowCount:0};}};const response=responseSink();
 await handleClinicalRoute({request:{method:"GET"},response,user:{id:"nurse-2",hospital_id:"hospital-1",role:"staff_nurse"},pool,pathname:"/api/v1/beds"});
 assert.match(calls[0].sql,/staff_ward_assignments/);assert.deepEqual(calls[0].params,["hospital-1","nurse-2"]);
});

test("patient-wise handover cannot reference a patient outside its current ward",async()=>{
 const calls=[];const pool={async query(sql,params){calls.push({sql,params});return {rows:[{id:"assignment"}],rowCount:1};},async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.includes("SELECT p.id FROM patients"))return {rows:[],rowCount:0};return {rows:[],rowCount:1};},release(){}};}};
 const request={method:"POST",async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify({ward_id:"11111111-1111-4111-8111-111111111111",patient_id:"22222222-2222-4222-8222-222222222222",shift_code:"M",handover_text:"Clinical update"}));}};
 const response=responseSink();await handleClinicalRoute({request,response,user:{id:"nurse-3",hospital_id:"hospital-1",role:"staff_nurse"},pool,pathname:"/api/v1/handovers"});
 assert.equal(response.status,404);assert.equal(response.body.error,"patient_not_in_ward");assert.equal(calls.some(x=>x.sql.startsWith("INSERT INTO handover_entries")),false);
});

test("Hospital Admin cannot assign a Ward Incharge; only Nursing Superintendent can",async()=>{
 const response=responseSink();const pool={async connect(){return {async query(sql){if(sql==="BEGIN"||sql==="ROLLBACK")return {rows:[],rowCount:0};if(sql.startsWith("SELECT role FROM app_users"))return {rows:[{role:"ward_incharge"}],rowCount:1};throw new Error("Unexpected query: "+sql);},release(){}};}};
 await handleClinicalRoute({request:{method:"POST",async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify({user_id:"33333333-3333-4333-8333-333333333333",ward_id:"44444444-4444-4444-8444-444444444444"}));}},response,user:{id:"admin-1",hospital_id:"hospital-1",role:"hospital_admin"},pool,pathname:"/api/v1/ward-assignments"});
 assert.equal(response.status,403);assert.equal(response.body.error,"only_nursing_superintendent_assigns_ward_incharge");
});

test("HR Manager staff directory contains Staff Nurses only",async()=>{
 const calls=[];const pool={async query(sql,params){calls.push({sql,params});return {rows:[],rowCount:0};}};
 const response=responseSink();await handleClinicalRoute({request:{method:"GET",url:"/api/v1/staff"},response,user:{id:"hr-1",hospital_id:"hospital-1",role:"hr_manager"},pool,pathname:"/api/v1/staff"});
 assert.equal(response.status,200);assert.match(calls[0].sql,/u\.role='staff_nurse'/);assert.doesNotMatch(calls[0].sql,/u\.role<>'super_admin'/);
});

test("Hospital Admin staff directory can manage hospital roles but never Super Admin",async()=>{
 const calls=[];const pool={async query(sql,params){calls.push({sql,params});return {rows:[],rowCount:0};}};
 const response=responseSink();await handleClinicalRoute({request:{method:"GET",url:"/api/v1/staff"},response,user:{id:"admin-1",hospital_id:"hospital-1",role:"hospital_admin"},pool,pathname:"/api/v1/staff"});
 assert.equal(response.status,200);assert.match(calls[0].sql,/u\.role<>'super_admin'/);
});

test("HR Manager ward assignment listing is restricted to Staff Nurses",async()=>{
 const calls=[];const pool={async query(sql,params){calls.push({sql,params});return {rows:[],rowCount:0};}};
 const response=responseSink();await handleClinicalRoute({request:{method:"GET",url:"/api/v1/ward-assignments"},response,user:{id:"hr-2",hospital_id:"hospital-1",role:"hr_manager"},pool,pathname:"/api/v1/ward-assignments"});
 assert.equal(response.status,200);assert.match(calls[0].sql,/u\.role='staff_nurse'/);
});

test("common ward handover stores structured equipment, medicine and ward notes",async()=>{
 const calls=[];const pool={
  async query(sql,params){calls.push({sql,params});return {rows:[{id:"assignment"}],rowCount:1};},
  async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.startsWith("INSERT INTO handover_entries"))return {rows:[{id:"handover-1",handover_payload:JSON.parse(params[5])}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}
 };
 const payload={equipment_status:"Oxygen monitor working; suction machine not working",important_medicine_notes:"Check emergency medicine stock",ward_common_notes:"Bed 4 needs cleaning"};
 const request={method:"POST",async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify({ward_id:"11111111-1111-4111-8111-111111111111",shift_code:"N",handover_text:"Night shift ward handover",handover_payload:payload}));}};
 const response=responseSink();await handleClinicalRoute({request,response,user:{id:"nurse-5",hospital_id:"hospital-1",role:"staff_nurse"},pool,pathname:"/api/v1/handovers"});
 assert.equal(response.status,201);const insert=calls.find(x=>x.sql.startsWith("INSERT INTO handover_entries"));assert.match(insert.sql,/handover_payload/);assert.deepEqual(JSON.parse(insert.params[5]),payload);
});

test("handover read includes structured payload and floor-room-unit location",async()=>{
 const calls=[];const pool={async query(sql,params){calls.push(sql);return {rows:[{id:"handover-2",handover_payload:{equipment_status:"Suction not working"},floor:"2nd Floor",room:"Room 204"}],rowCount:1};}};
 const response=responseSink();await handleClinicalRoute({request:{method:"GET",url:"/api/v1/handovers"},response,user:{id:"ns-1",hospital_id:"hospital-1",role:"nursing_superintendent"},pool,pathname:"/api/v1/handovers"});
 assert.equal(response.status,200);assert.match(calls[0],/h\.handover_payload/);assert.match(calls[0],/w\.room/);assert.equal(response.body.data[0].room,"Room 204");
});

test("Super Admin summary returns aggregate department counts without patient details",async()=>{
 const calls=[];const pool={async query(sql,params){calls.push(sql);if(sql.includes("patient_total")&&sql.includes("completed_shifts"))return {rows:[{patient_total:5,department_total:2,nursing_staff_total:10,present_today:7,currently_working:4,completed_shifts:3}],rowCount:1};return {rows:[{department_name:"Medicine",patient_total:3},{department_name:"Surgery",patient_total:2}],rowCount:2};}};
 const response=responseSink();await handleClinicalRoute({request:{method:"GET"},response,user:{id:"super-1",hospital_id:"hospital-1",role:"super_admin"},pool,pathname:"/api/v1/super-admin/summary"});
 assert.equal(response.status,200);assert.equal(response.body.data.patient_total,5);assert.equal(response.body.data.department_patient_counts.length,2);
 assert.match(calls[0],/assistant_nursing_superintendent/);assert.match(calls[0],/ward_incharge/);assert.match(calls[1],/COUNT\(DISTINCT p\.id\)/i);assert.doesNotMatch(calls[1],/p\.display_name|p\.local_patient_number/i);
});

test("repeated handover acknowledgement is idempotent and does not add duplicate audit events",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push(sql);if(sql.startsWith("SELECT id,ward_id FROM handover_entries"))return {rows:[{id:"handover-1",ward_id:"ward-1"}],rowCount:1};if(sql.startsWith("INSERT INTO handover_acknowledgements"))return {rows:[],rowCount:0};return {rows:[],rowCount:1};},release(){}};}};
 const response=responseSink();await handleClinicalRoute({request:{method:"POST"},response,user:{id:"ns-2",hospital_id:"hospital-1",role:"nursing_superintendent"},pool,pathname:"/api/v1/handovers/11111111-1111-4111-8111-111111111111/acknowledge"});
 assert.equal(response.status,200);assert.equal(response.body.acknowledged,true);assert.equal(calls.some(x=>x.includes("INSERT INTO audit_events")),false);
});

test("patient search keeps Staff Nurse results inside the assigned-patient scope",async()=>{
 const calls=[];const pool={async query(sql,params){calls.push({sql,params});return {rows:[],rowCount:0};}};
 const response=responseSink();await handleClinicalRoute({request:{method:"GET",url:"/api/v1/patients?q=Ward%20A"},response,user:{id:"nurse-search",hospital_id:"hospital-1",role:"staff_nurse"},pool,pathname:"/api/v1/patients"});
 assert.equal(response.status,200);assert.match(calls[0].sql,/assigned_staff_user_id=\$2/);assert.match(calls[0].sql,/p\.display_name ILIKE \$3/);assert.deepEqual(calls[0].params,["hospital-1","nurse-search","%Ward A%"]);
});


test("patient cannot be assigned to an occupied bed and existing assignment is preserved",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push({sql,params});
  if(sql==="BEGIN"||sql==="ROLLBACK")return {rows:[],rowCount:0};
  if(sql.startsWith("SELECT id FROM patients"))return {rows:[{id:"patient-new"}],rowCount:1};
  if(sql.startsWith("SELECT id FROM wards"))return {rows:[{id:"ward-1"}],rowCount:1};
  if(sql.startsWith("SELECT id FROM beds"))return {rows:[{id:"bed-1"}],rowCount:1};
  if(sql.startsWith("SELECT id FROM patient_ward_assignments"))return {rows:[{id:"existing-assignment"}],rowCount:1};
  throw new Error("Unexpected query: "+sql);
 },release(){}};}};
 const request={method:"POST",async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify({patient_id:"11111111-1111-4111-8111-111111111111",ward_id:"22222222-2222-4222-8222-222222222222",bed_id:"33333333-3333-4333-8333-333333333333"}));}};
 const response=responseSink();await handleClinicalRoute({request,response,user:{id:"ha-1",hospital_id:"hospital-1",role:"hospital_admin"},pool,pathname:"/api/v1/patient-assignments"});
 assert.equal(response.status,409);assert.equal(response.body.error,"bed_occupied");
 assert.ok(calls.some(x=>x.sql==="ROLLBACK"));
 assert.equal(calls.some(x=>x.sql.startsWith("UPDATE patient_ward_assignments")),false);
 assert.equal(calls.some(x=>x.sql.startsWith("INSERT INTO patient_ward_assignments")),false);
});
