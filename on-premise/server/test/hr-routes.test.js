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

test("Ward Incharge leave list is scoped to their own requests",async()=>{
 let queryArgs=null;const pool={async query(sql,params){queryArgs={sql,params};return {rows:[{id:"own-leave",user_id:"ward1"}],rowCount:1};}};
 const response=sink();await handleHrRoute({request:request("GET",{}),response,user:{id:"ward1",hospital_id:"h1",role:"ward_incharge"},pool,pathname:"/api/v1/leave-requests"});
 assert.equal(response.status,200);assert.deepEqual(queryArgs.params,["h1","ward1"]);assert.ok(queryArgs.sql.includes("AND l.user_id=$2"));assert.equal(response.body.data.length,1);
});

test("Ward Incharge can submit a leave request only for their own account",async()=>{
 const calls=[];const pool={
  async query(sql,params){calls.push({sql,params});return {rows:[],rowCount:0};},
  async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.startsWith("INSERT INTO leave_requests"))return {rows:[{id:"leave-ward-1",status:"pending",leave_type:"casual"}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}
 };
 const response=sink();await handleHrRoute({request:request("POST",{leave_type:"casual",start_date:"2026-12-28",end_date:"2026-12-28",reason:"Personal work"}),response,user:{id:"ward1",hospital_id:"h1",role:"ward_incharge"},pool,pathname:"/api/v1/leave-requests"});
 assert.equal(response.status,201);assert.equal(response.body.data.status,"pending");assert.deepEqual(calls.find(x=>x.sql.startsWith("INSERT INTO leave_requests")).params,["h1","ward1","casual","2026-12-28","2026-12-28","Personal work"]);
});

test("leave review requires a reason when rejecting and rejects non-reviewer roles",async()=>{
 const response=sink();const pool={};
 await assert.rejects(()=>handleHrRoute({request:request("POST",{status:"rejected"}),response,user:{id:"nurse1",hospital_id:"h1",role:"staff_nurse"},pool,pathname:"/api/v1/leave-requests/11111111-1111-4111-8111-111111111111/review"}),{code:"forbidden"});
 const hrResponse=sink();await handleHrRoute({request:request("POST",{status:"rejected"}),response:hrResponse,user:{id:"hr1",hospital_id:"h1",role:"hr_manager"},pool,pathname:"/api/v1/leave-requests/11111111-1111-4111-8111-111111111111/review"});
 assert.equal(hrResponse.status,400);assert.equal(hrResponse.body.error,"invalid_leave_review");
});

test("HR creates a Nursing Profile only for an active Staff Nurse with a reserved ID",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.startsWith("SELECT id FROM app_users"))return {rows:[{id:"22222222-2222-4222-8222-222222222222"}],rowCount:1};if(sql.startsWith("SELECT id,employee_id,submission_status FROM employee_profiles"))return {rows:[],rowCount:0};if(sql.startsWith("SELECT id FROM employee_id_reservations"))return {rows:[{id:"reservation-1"}],rowCount:1};if(sql.startsWith("INSERT INTO employee_profiles"))return {rows:[{id:"profile-1",user_id:params[1],employee_id:params[2],title:params[3],gender:params[4]}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}};
 const response=sink();await handleHrRoute({request:request("POST",{user_id:"22222222-2222-4222-8222-222222222222",employee_id:"NUR-AMD-26-0001",gender:"female",designation:"Staff Nurse"}),response,user:{id:"hr1",hospital_id:"h1",role:"hr_manager"},pool,pathname:"/api/v1/hr/profiles"});
 assert.equal(response.status,201);assert.equal(response.body.data.title,"Staff Sister");assert.ok(calls.some(x=>x.sql.startsWith("UPDATE employee_id_reservations")));
});

test("Nursing Profile updates preserve the existing permanent employee ID",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.startsWith("SELECT id FROM app_users"))return {rows:[{id:"22222222-2222-4222-8222-222222222222"}],rowCount:1};if(sql.startsWith("SELECT id,employee_id,submission_status FROM employee_profiles"))return {rows:[{id:"profile-1",employee_id:"NUR-AMD-26-0001",submission_status:"draft"}],rowCount:1};if(sql.startsWith("INSERT INTO employee_profiles"))return {rows:[{id:"profile-1",user_id:params[1],employee_id:params[2],title:params[3],gender:params[4]}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}};
 const response=sink();await handleHrRoute({request:request("POST",{user_id:"22222222-2222-4222-8222-222222222222",employee_id:"NUR-AMD-26-0001",gender:"male",designation:"Senior Staff Nurse"}),response,user:{id:"hr1",hospital_id:"h1",role:"hr_manager"},pool,pathname:"/api/v1/hr/profiles"});
 assert.equal(response.status,201);assert.equal(response.body.data.employee_id,"NUR-AMD-26-0001");assert.equal(calls.some(x=>x.sql.startsWith("SELECT id FROM employee_id_reservations")),false);assert.equal(calls.some(x=>x.sql.startsWith("UPDATE employee_id_reservations")),false);
});


test("HR can assign a reserved employee ID to one active Staff Nurse account",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.startsWith("SELECT id FROM app_users"))return {rows:[{id:params[0]}],rowCount:1};if(sql.startsWith("UPDATE employee_id_reservations"))return {rows:[{id:"reservation-1",employee_id:"NUR-AMD-26-0009",status:"linked"}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}};
 const response=sink();await handleHrRoute({request:request("POST",{user_id:"22222222-2222-4222-8222-222222222222",employee_id:"NUR-AMD-26-0009"}),response,user:{id:"hr1",hospital_id:"h1",role:"hr_manager"},pool,pathname:"/api/v1/hr/employee-ids/assign"});
 assert.equal(response.status,200);assert.ok(calls.some(x=>x.sql.startsWith("UPDATE employee_id_reservations")));
});

test("Staff Nurse creates own Nursing Profile using only the HR-assigned employee ID",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.startsWith("SELECT id FROM app_users"))return {rows:[{id:params[0]}],rowCount:1};if(sql.startsWith("SELECT id,employee_id,submission_status FROM employee_profiles"))return {rows:[],rowCount:0};if(sql.startsWith("SELECT id,employee_id FROM employee_id_reservations"))return {rows:[{id:"reservation-1",employee_id:"NUR-AMD-26-0010"}],rowCount:1};if(sql.startsWith("INSERT INTO employee_profiles"))return {rows:[{id:"profile-1",user_id:params[1],employee_id:params[2],title:params[3],gender:params[4],submission_status:"draft"}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}};
 const response=sink();await handleHrRoute({request:request("POST",{gender:"female",designation:"Staff Nurse"}),response,user:{id:"22222222-2222-4222-8222-222222222222",hospital_id:"h1",role:"staff_nurse"},pool,pathname:"/api/v1/hr/profiles"});
 assert.equal(response.status,201);assert.equal(response.body.data.employee_id,"NUR-AMD-26-0010");assert.equal(calls.some(x=>x.sql.startsWith("SELECT id,employee_id FROM employee_id_reservations")),true);assert.equal(calls.some(x=>x.sql.startsWith("UPDATE employee_id_reservations")),false);
});

test("Staff Nurse cannot submit Nursing Profile until all mandatory documents are present",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.startsWith("SELECT id,previous_experience,submission_status"))return {rows:[{id:"profile-1",previous_experience:false,submission_status:"draft"}],rowCount:1};if(sql.startsWith("SELECT DISTINCT ON(document_type)"))return {rows:[{document_type:"identity_proof",verification_status:"pending"}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}};
 const response=sink();await handleHrRoute({request:request("POST",{}),response,user:{id:"nurse1",hospital_id:"h1",role:"staff_nurse"},pool,pathname:"/api/v1/hr/profiles/submit"});
 assert.equal(response.status,400);assert.equal(response.body.error,"required_documents_missing");assert.ok(response.body.missing.includes("passport_photo"));assert.equal(calls.some(x=>x.sql.startsWith("UPDATE employee_profiles SET submission_status='submitted'")),false);
});

test("HR can mark a submitted Nursing Profile as requiring correction",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.startsWith("UPDATE employee_profiles SET submission_status"))return {rows:[{id:params[3],user_id:"nurse1",submission_status:"correction_required",review_note:params[1]}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}};
 const response=sink();await handleHrRoute({request:request("POST",{status:"correction_required",review_note:"Upload a clearer registration certificate."}),response,user:{id:"hr1",hospital_id:"h1",role:"hr_manager"},pool,pathname:"/api/v1/hr/profiles/11111111-1111-4111-8111-111111111111/review"});
 assert.equal(response.status,200);assert.equal(response.body.data.submission_status,"correction_required");assert.ok(calls.some(x=>x.sql.includes("INSERT INTO audit_events")));
});


test("HR cannot approve Nursing Profile while mandatory documents remain unverified",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.startsWith("SELECT previous_experience"))return {rows:[{previous_experience:false}],rowCount:1};if(sql.startsWith("SELECT DISTINCT ON(document_type)"))return {rows:[{document_type:"identity_proof",verification_status:"pending"}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}};
 const response=sink();await handleHrRoute({request:request("POST",{status:"approved"}),response,user:{id:"hr1",hospital_id:"h1",role:"hr_manager"},pool,pathname:"/api/v1/hr/profiles/11111111-1111-4111-8111-111111111111/review"});
 assert.equal(response.status,409);assert.equal(response.body.error,"required_documents_not_approved");assert.equal(calls.some(x=>x.sql.startsWith("UPDATE employee_profiles SET submission_status")),false);
});


test("Staff Nurse cannot change uploaded documents after profile submission until HR requests correction",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.startsWith("SELECT id,user_id,submission_status"))return {rows:[{id:params[0],user_id:"22222222-2222-4222-8222-222222222222",submission_status:"submitted"}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}};
 const body={employee_profile_id:"11111111-1111-4111-8111-111111111111",document_type:"identity_proof",file_name:"proof.png",mime_type:"image/png",content_base64:Buffer.from([137,80,78,71,13,10,26,10]).toString("base64")};
 const response=sink();await handleHrRoute({request:request("POST",body),response,user:{id:"22222222-2222-4222-8222-222222222222",hospital_id:"h1",role:"staff_nurse"},pool,pathname:"/api/v1/hr/documents"});
 assert.equal(response.status,409);assert.equal(response.body.error,"profile_not_editable");assert.equal(calls.some(x=>x.sql.startsWith("INSERT INTO employee_documents")),false);
});


test("HR cannot edit a submitted Nursing Profile before a correction cycle",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.startsWith("SELECT id FROM app_users"))return {rows:[{id:params[0]}],rowCount:1};if(sql.startsWith("SELECT id,employee_id,submission_status FROM employee_profiles"))return {rows:[{id:"profile-1",employee_id:"NUR-AMD-26-0001",submission_status:"submitted"}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}};
 const response=sink();await handleHrRoute({request:request("POST",{user_id:"22222222-2222-4222-8222-222222222222",employee_id:"NUR-AMD-26-0001",gender:"female",designation:"Staff Nurse"}),response,user:{id:"hr1",hospital_id:"h1",role:"hr_manager"},pool,pathname:"/api/v1/hr/profiles"});
 assert.equal(response.status,409);assert.equal(response.body.error,"profile_locked_after_submission");assert.equal(calls.some(x=>x.sql.startsWith("INSERT INTO employee_profiles")),false);
});


test("Staff Nurse document list is scoped to their own Nursing Profile",async()=>{
 let args=null;const pool={async query(sql,params){args={sql,params};return {rows:[],rowCount:0};}};
 const response=sink();await handleHrRoute({request:request("GET",{}),response,user:{id:"nurse-1",hospital_id:"h1",role:"staff_nurse"},pool,pathname:"/api/v1/hr/documents"});
 assert.equal(response.status,200);assert.ok(args.sql.includes("AND p.user_id=$2"));assert.deepEqual(args.params,["h1","nurse-1"]);
});

test("Staff Nurse document download is restricted to their own profile and hospital",async()=>{
 let args=null;const pool={async query(sql,params){args={sql,params};return {rows:[],rowCount:0};}};
 const response=sink();await handleHrRoute({request:request("GET",{}),response,user:{id:"nurse-2",hospital_id:"h1",role:"staff_nurse"},pool,pathname:"/api/v1/hr/documents/11111111-1111-4111-8111-111111111111/file"});
 assert.equal(response.status,404);assert.ok(args.sql.includes("d.hospital_id=$2"));assert.ok(args.sql.includes("AND p.user_id=$3"));assert.deepEqual(args.params,["11111111-1111-4111-8111-111111111111","h1","nurse-2"]);
});
