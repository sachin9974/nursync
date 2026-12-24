import test from "node:test";
import assert from "node:assert/strict";
import {handleHrRoute} from "../src/hr-routes.js";

function sink(){return {status:0,body:null,writeHead(status){this.status=status;},end(body){this.body=body&&Buffer.isBuffer(body)?body:JSON.parse(body);}};}
function request(method,body,url="/"){return {method,url,async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(body));}};}

test("only HR Manager can reserve employee IDs",async()=>{
 const response=sink();
 await assert.rejects(()=>handleHrRoute({request:request("POST",{}),response,user:{id:"nurse",hospital_id:"h1",role:"staff_nurse"},pool:{},pathname:"/api/v1/hr/employee-ids/reserve"}),{code:"forbidden"});
});

test("HR employee ID reservation is hospital-prefixed and audited in one transaction",async()=>{
 const calls=[];
 const pool={async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.startsWith("SELECT hospital_code"))return {rows:[{hospital_code:"NURAMD"}],rowCount:1};if(sql.startsWith("INSERT INTO employee_id_counters"))return {rows:[{last_value:7}],rowCount:1};if(sql.startsWith("INSERT INTO employee_id_reservations"))return {rows:[{id:"reservation-1",employee_id:"NUR-NURAMD-"+String(new Date().getFullYear()).slice(-2)+"-0007",status:"reserved",reserved_at:"2026-12-24"}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}};
 const response=sink();await handleHrRoute({request:request("POST",{}),response,user:{id:"hr1",hospital_id:"h1",role:"hr_manager"},pool,pathname:"/api/v1/hr/employee-ids/reserve"});
 assert.equal(response.status,201);assert.equal(response.body.data.employee_id.endsWith("-0007"),true);
 assert.ok(calls.some(x=>x.sql==="BEGIN"));assert.ok(calls.some(x=>x.sql==="COMMIT"));assert.ok(calls.some(x=>x.sql.includes("INSERT INTO audit_events")));
});

test("document upload rejects a file whose bytes do not match its declared MIME type",async()=>{
 const response=sink();let connected=false;
 const pool={async connect(){connected=true;throw new Error("database must not be reached");}};
 const body={employee_profile_id:"11111111-1111-4111-8111-111111111111",document_type:"identity_proof",file_name:"proof.pdf",mime_type:"application/pdf",content_base64:Buffer.from("not a pdf").toString("base64")};
 await handleHrRoute({request:request("POST",body),response,user:{id:"hr1",hospital_id:"h1",role:"hr_manager"},pool,pathname:"/api/v1/hr/documents"});
 assert.equal(response.status,400);assert.equal(response.body.error,"invalid_document_file");assert.equal(connected,false);
});

test("Staff Nurse can submit a leave request only for their own account",async()=>{
 const calls=[];const pool={
  async query(sql,params){calls.push({sql,params});return {rows:[{id:"leave-1",status:"pending",leave_type:"sick"}],rowCount:1};},
  async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.startsWith("INSERT INTO leave_requests"))return {rows:[{id:"leave-1",status:"pending",leave_type:"sick"}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}
 };
 const response=sink();await handleHrRoute({request:request("POST",{leave_type:"sick",start_date:"2026-12-28",end_date:"2026-12-29",reason:"Fever and rest"}),response,user:{id:"nurse1",hospital_id:"h1",role:"staff_nurse"},pool,pathname:"/api/v1/leave-requests"});
 assert.equal(response.status,201);assert.equal(response.body.data.status,"pending");assert.deepEqual(calls.find(x=>x.sql.startsWith("INSERT INTO leave_requests")).params,["h1","nurse1","sick","2026-12-28","2026-12-29","Fever and rest"]);
});

test("leave review requires a reason when rejecting and rejects non-reviewer roles",async()=>{
 const response=sink();const pool={};
 await assert.rejects(()=>handleHrRoute({request:request("POST",{status:"rejected"}),response,user:{id:"nurse1",hospital_id:"h1",role:"staff_nurse"},pool,pathname:"/api/v1/leave-requests/11111111-1111-4111-8111-111111111111/review"}),{code:"forbidden"});
 const hrResponse=sink();await handleHrRoute({request:request("POST",{status:"rejected"}),response:hrResponse,user:{id:"hr1",hospital_id:"h1",role:"hr_manager"},pool,pathname:"/api/v1/leave-requests/11111111-1111-4111-8111-111111111111/review"});
 assert.equal(hrResponse.status,400);assert.equal(hrResponse.body.error,"invalid_leave_review");
});

test("HR creates a Nursing Profile only for an active Staff Nurse with a reserved ID",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.startsWith("SELECT id FROM app_users"))return {rows:[{id:"22222222-2222-4222-8222-222222222222"}],rowCount:1};if(sql.startsWith("SELECT id,employee_id FROM employee_profiles"))return {rows:[],rowCount:0};if(sql.startsWith("SELECT id FROM employee_id_reservations"))return {rows:[{id:"reservation-1"}],rowCount:1};if(sql.startsWith("INSERT INTO employee_profiles"))return {rows:[{id:"profile-1",user_id:params[1],employee_id:params[2],title:params[3],gender:params[4]}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}};
 const response=sink();await handleHrRoute({request:request("POST",{user_id:"22222222-2222-4222-8222-222222222222",employee_id:"NUR-AMD-26-0001",gender:"female",designation:"Staff Nurse"}),response,user:{id:"hr1",hospital_id:"h1",role:"hr_manager"},pool,pathname:"/api/v1/hr/profiles"});
 assert.equal(response.status,201);assert.equal(response.body.data.title,"Staff Sister");assert.ok(calls.some(x=>x.sql.startsWith("UPDATE employee_id_reservations")));
});

test("Nursing Profile updates preserve the existing permanent employee ID",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.startsWith("SELECT id FROM app_users"))return {rows:[{id:"22222222-2222-4222-8222-222222222222"}],rowCount:1};if(sql.startsWith("SELECT id,employee_id FROM employee_profiles"))return {rows:[{id:"profile-1",employee_id:"NUR-AMD-26-0001"}],rowCount:1};if(sql.startsWith("INSERT INTO employee_profiles"))return {rows:[{id:"profile-1",user_id:params[1],employee_id:params[2],title:params[3],gender:params[4]}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}};
 const response=sink();await handleHrRoute({request:request("POST",{user_id:"22222222-2222-4222-8222-222222222222",employee_id:"NUR-AMD-26-0001",gender:"male",designation:"Senior Staff Nurse"}),response,user:{id:"hr1",hospital_id:"h1",role:"hr_manager"},pool,pathname:"/api/v1/hr/profiles"});
 assert.equal(response.status,201);assert.equal(response.body.data.employee_id,"NUR-AMD-26-0001");assert.equal(calls.some(x=>x.sql.startsWith("SELECT id FROM employee_id_reservations")),false);assert.equal(calls.some(x=>x.sql.startsWith("UPDATE employee_id_reservations")),false);
});
