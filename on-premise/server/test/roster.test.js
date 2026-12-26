import test from "node:test";
import assert from "node:assert/strict";
import {handleClinicalRoute} from "../src/clinical-routes.js";

function responseSink(){return {status:0,body:null,writeHead(status){this.status=status;},end(body){this.body=JSON.parse(body);}};}
function postRequest(body){return {method:"POST",url:"/api/v1/rosters",async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(body));}};}
const hospital="11111111-1111-4111-8111-111111111111";
const nurse="22222222-2222-4222-8222-222222222222";
const ward="33333333-3333-4333-8333-333333333333";
const manager={id:"44444444-4444-4444-8444-444444444444",hospital_id:hospital,role:"nursing_superintendent"};

test("Nursing Superintendent can assign a roster only to active staff assigned to the ward",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.startsWith("SELECT role FROM app_users"))return {rows:[{role:"staff_nurse"}],rowCount:1};if(sql.startsWith("SELECT id FROM staff_ward_assignments"))return {rows:[{id:"assignment"}],rowCount:1};if(sql.startsWith("SELECT id FROM attendance_records"))return {rows:[],rowCount:0};if(sql.startsWith("INSERT INTO duty_rosters"))return {rows:[{id:"roster",user_id:nurse,ward_id:ward,duty_date:"2026-12-25",shift_code:"N"}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}};
 const response=responseSink();await handleClinicalRoute({request:postRequest({user_id:nurse,ward_id:ward,duty_date:"2026-12-25",shift_code:"N"}),response,user:manager,pool,pathname:"/api/v1/rosters"});
 assert.equal(response.status,200);assert.equal(response.body.data.shift_code,"N");assert.ok(calls.some(x=>x.sql.startsWith("INSERT INTO duty_rosters")));
});

test("Ward Incharge can roster Staff Nurse only inside their own assigned ward",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.startsWith("SELECT role FROM app_users"))return {rows:[{role:"staff_nurse"}],rowCount:1};if(sql.startsWith("SELECT id FROM staff_ward_assignments"))return {rows:[{id:"assignment"}],rowCount:1};if(sql.startsWith("SELECT id FROM attendance_records"))return {rows:[],rowCount:0};if(sql.startsWith("INSERT INTO duty_rosters"))return {rows:[{id:"roster",shift_code:"M"}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}};
 const response=responseSink();await handleClinicalRoute({request:postRequest({user_id:nurse,ward_id:ward,duty_date:"2026-12-25",shift_code:"M"}),response,user:{id:"55555555-5555-4555-8555-555555555555",hospital_id:hospital,role:"ward_incharge"},pool,pathname:"/api/v1/rosters"});
 assert.equal(response.status,200);assert.equal(calls.filter(x=>x.sql.startsWith("SELECT id FROM staff_ward_assignments")).length,2);
});

test("invalid calendar dates are rejected before database writes",async()=>{
 let connected=false;const pool={async connect(){connected=true;throw Error("should not connect");}};
 const response=responseSink();await handleClinicalRoute({request:postRequest({user_id:nurse,ward_id:ward,duty_date:"2026-02-30",shift_code:"M"}),response,user:manager,pool,pathname:"/api/v1/rosters"});
 assert.equal(response.status,400);assert.equal(connected,false);
});

test("only the eight-role roster managers and assigned staff can read rosters",async()=>{
 const calls=[];const pool={async query(sql,params){calls.push({sql,params});return {rows:[],rowCount:0};}};
 const response=responseSink();await handleClinicalRoute({request:{method:"GET",url:"/api/v1/rosters?date=2026-12-25"},response,user:{id:nurse,hospital_id:hospital,role:"staff_nurse"},pool,pathname:"/api/v1/rosters"});
 assert.equal(response.status,200);assert.match(calls[0].sql,/r\.user_id=\$2/);assert.match(calls[0].sql,/a\.check_in_at/);assert.match(calls[0].sql,/LEFT JOIN attendance_records/);assert.deepEqual(calls[0].params,[hospital,nurse,"2026-12-25"]);
});

test("attendance check-in rejects an OFF roster and does not create attendance",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.includes("FROM attendance_records")&&sql.includes("check_out_at IS NULL"))return {rows:[],rowCount:0};if(sql.includes("FROM attendance_records WHERE")&&sql.includes("duty_date=$3"))return {rows:[],rowCount:0};if(sql.includes("FROM duty_rosters"))return {rows:[{ward_id:ward,shift_code:"OFF",duty_date:"2026-12-25",too_early:false}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}};
 const request={method:"POST",async *[Symbol.asyncIterator](){}};const response=responseSink();
 await handleClinicalRoute({request,response,user:{id:nurse,hospital_id:hospital,role:"staff_nurse"},pool,pathname:"/api/v1/attendance/check-in"});
 assert.equal(response.status,409);assert.equal(response.body.error,"off_day");assert.equal(calls.some(x=>x.sql.startsWith("INSERT INTO attendance_records")),false);
});

test("attendance check-in uses the ward from today's assigned roster",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.includes("FROM attendance_records")&&sql.includes("check_out_at IS NULL"))return {rows:[],rowCount:0};if(sql.includes("FROM attendance_records WHERE")&&sql.includes("duty_date=$3"))return {rows:[],rowCount:0};if(sql.includes("FROM duty_rosters"))return {rows:[{ward_id:ward,shift_code:"N",duty_date:"2026-12-25",too_early:false}],rowCount:1};if(sql.includes("FROM staff_ward_assignments"))return {rows:[{id:"assignment"}],rowCount:1};if(sql.startsWith("INSERT INTO attendance_records"))return {rows:[{id:"attendance",ward_id:ward}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}};
 const request={method:"POST",async *[Symbol.asyncIterator](){}};const response=responseSink();
 await handleClinicalRoute({request,response,user:{id:nurse,hospital_id:hospital,role:"staff_nurse"},pool,pathname:"/api/v1/attendance/check-in"});
 assert.equal(response.status,200);const rosterQuery=calls.find(x=>x.sql.includes("FROM duty_rosters"));assert.match(rosterQuery.sql,/shift_code='N'.*date-1/s);const prior=calls.find(x=>x.sql.includes("duty_date=$3"));assert.deepEqual(prior.params,[hospital,nurse,"2026-12-25"]);const insert=calls.find(x=>x.sql.startsWith("INSERT INTO attendance_records"));assert.match(insert.sql,/duty_date.*\$4/);assert.match(insert.sql,/date > \$4::date/);assert.deepEqual(insert.params,[hospital,nurse,ward,"2026-12-25","19:00"]);
});


test("overnight Night Shift can check in after midnight against the previous duty date",async()=>{
 const calls=[];const pool={async connect(){return {async query(sql,params){calls.push({sql,params});
  if(sql.includes("FROM attendance_records")&&sql.includes("check_out_at IS NULL"))return {rows:[],rowCount:0};
  if(sql.includes("FROM duty_rosters"))return {rows:[{ward_id:ward,shift_code:"N",duty_date:"2026-12-25",too_early:false}],rowCount:1};
  if(sql.includes("FROM attendance_records WHERE")&&sql.includes("duty_date=$3"))return {rows:[],rowCount:0};
  if(sql.includes("FROM staff_ward_assignments"))return {rows:[{id:"assignment"}],rowCount:1};
  if(sql.startsWith("INSERT INTO attendance_records"))return {rows:[{id:"attendance-night",duty_date:"2026-12-25",ward_id:ward,status:"late"}],rowCount:1};
  return {rows:[],rowCount:1};
 },release(){}};}};
 const request={method:"POST",async *[Symbol.asyncIterator](){}};const response=responseSink();
 await handleClinicalRoute({request,response,user:{id:nurse,hospital_id:hospital,role:"staff_nurse"},pool,pathname:"/api/v1/attendance/check-in"});
 assert.equal(response.status,200);
 const rosterQuery=calls.find(x=>x.sql.includes("FROM duty_rosters"));
 assert.match(rosterQuery.sql,/shift_code='N'.*date-1/s);
 assert.match(rosterQuery.sql,/::time < time '07:00'/);
 const prior=calls.find(x=>x.sql.includes("duty_date=$3"));
 assert.deepEqual(prior.params,[hospital,nurse,"2026-12-25"]);
 const insert=calls.find(x=>x.sql.startsWith("INSERT INTO attendance_records"));
 assert.deepEqual(insert.params,[hospital,nurse,ward,"2026-12-25","19:00"]);
 assert.match(insert.sql,/date > \$4::date/);
});


test("Staff Nurse can retrieve a bounded date range for weekly and monthly duty summaries",async()=>{
 const calls=[];const pool={async query(sql,params){calls.push({sql,params});return {rows:[],rowCount:0};}};
 const response=responseSink();await handleClinicalRoute({request:{method:"GET",url:"/api/v1/rosters?from=2026-12-01&to=2026-12-26"},response,user:{id:nurse,hospital_id:hospital,role:"staff_nurse"},pool,pathname:"/api/v1/rosters"});
 assert.equal(response.status,200);assert.match(calls[0].sql,/r\.user_id=\$2/);assert.match(calls[0].sql,/r\.duty_date BETWEEN \$3 AND \$4/);assert.deepEqual(calls[0].params,[hospital,nurse,"2026-12-01","2026-12-26"]);
});

test("roster date ranges longer than 63 calendar days are rejected before database access",async()=>{
 let queried=false;const pool={async query(){queried=true;return {rows:[],rowCount:0};}};
 const response=responseSink();await handleClinicalRoute({request:{method:"GET",url:"/api/v1/rosters?from=2026-01-01&to=2026-03-10"},response,user:{id:nurse,hospital_id:hospital,role:"staff_nurse"},pool,pathname:"/api/v1/rosters"});
 assert.equal(response.status,400);assert.equal(response.body.error,"invalid_duty_date_range");assert.equal(queried,false);
});


test("Ward Incharge ward assignments list contains Staff Nurses only in the assigned ward",async()=>{
 const calls=[];const pool={async query(sql,params){calls.push({sql,params});return {rows:[],rowCount:0};}};
 const response=responseSink();await handleClinicalRoute({request:{method:"GET",url:"/api/v1/ward-assignments"},response,user:{id:"55555555-5555-4555-8555-555555555555",hospital_id:hospital,role:"ward_incharge"},pool,pathname:"/api/v1/ward-assignments"});
 assert.equal(response.status,200);assert.match(calls[0].sql,/u\.role='staff_nurse'/);assert.match(calls[0].sql,/staff_ward_assignments own/);assert.deepEqual(calls[0].params,[hospital,"55555555-5555-4555-8555-555555555555"]);
});

test("Ward Incharge roster list contains Staff Nurses only in the assigned ward",async()=>{
 const calls=[];const pool={async query(sql,params){calls.push({sql,params});return {rows:[],rowCount:0};}};
 const response=responseSink();await handleClinicalRoute({request:{method:"GET",url:"/api/v1/rosters?date=2026-12-25"},response,user:{id:"55555555-5555-4555-8555-555555555555",hospital_id:hospital,role:"ward_incharge"},pool,pathname:"/api/v1/rosters"});
 assert.equal(response.status,200);assert.match(calls[0].sql,/u\.role='staff_nurse'/);assert.match(calls[0].sql,/staff_ward_assignments own/);assert.deepEqual(calls[0].params,[hospital,"55555555-5555-4555-8555-555555555555","2026-12-25"]);
});
