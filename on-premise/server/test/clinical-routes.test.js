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
