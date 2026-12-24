import test from "node:test";
import assert from "node:assert/strict";
import {createNurSyncServer} from "../src/server.js";
import {hashToken} from "../src/security.js";

const config={sessionSecret:"password-reset-test-secret-longer-than-32-bytes",sessionHours:12};
const admin={id:"11111111-1111-4111-8111-111111111111",hospital_id:"22222222-2222-4222-8222-222222222222",email:"admin@hospital.local",full_name:"Hospital Admin",role:"hospital_admin"};
const staff={id:"33333333-3333-4333-8333-333333333333",hospital_id:admin.hospital_id,role:"staff_nurse",is_active:true};
async function withServer(pool,run){const server=createNurSyncServer({pool,config});await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));const url="http://127.0.0.1:"+server.address().port;try{await run(url);}finally{await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}}
function mockPool({target=staff,reset={id:"44444444-4444-4444-8444-444444444444",user_id:staff.id,hospital_id:admin.hospital_id},sessionUser=admin}={}){
 const calls=[];return {calls,async query(sql,params){if(sql.includes("FROM auth_sessions s JOIN app_users"))return {rows:[sessionUser],rowCount:1};throw Error("Unexpected pool query "+sql);},async connect(){return {async query(sql,params){calls.push({sql,params});if(sql.includes("SELECT id,role,is_active FROM app_users"))return {rows:target?[target]:[],rowCount:target?1:0};if(sql.includes("SELECT id,user_id,hospital_id FROM password_reset_tokens"))return {rows:reset?[reset]:[],rowCount:reset?1:0};return {rows:[],rowCount:1};},release(){}};}};}
test("Hospital Admin can issue a tenant-scoped one-time reset token",async()=>{
 const pool=mockPool();await withServer(pool,async url=>{const r=await fetch(url+"/api/v1/users/"+staff.id+"/password-reset",{method:"POST",headers:{authorization:"Bearer admin-session"}});assert.equal(r.status,201);const body=await r.json();assert.equal(body.delivery,"copy_and_share_securely_within_hospital");const insert=pool.calls.find(x=>x.sql.startsWith("INSERT INTO password_reset_tokens"));assert.equal(insert.params[0],admin.hospital_id);assert.equal(insert.params[1],staff.id);assert.equal(insert.params[2],hashToken(body.reset_token,config.sessionSecret));});
});
test("HR Manager cannot reset a non-Staff-Nurse account",async()=>{
 const hr={...admin,role:"hr_manager"};const pool=mockPool({sessionUser:hr,target:{...staff,role:"nursing_superintendent"}});await withServer(pool,async url=>{const r=await fetch(url+"/api/v1/users/"+staff.id+"/password-reset",{method:"POST",headers:{authorization:"Bearer hr-session"}});assert.equal(r.status,403);assert.equal(pool.calls.some(x=>x.sql.startsWith("INSERT INTO password_reset_tokens")),false);});
});
test("one-time password reset updates password and revokes every active session",async()=>{
 const pool=mockPool();await withServer(pool,async url=>{const r=await fetch(url+"/api/v1/auth/password-reset/complete",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({reset_token:"a-valid-random-token-value-that-is-long-enough",new_password:"brand-new-strong-password-123"})});assert.equal(r.status,200);assert.equal((await r.json()).sessions_revoked,true);assert.ok(pool.calls.some(x=>x.sql.startsWith("UPDATE app_users SET password_hash")));assert.ok(pool.calls.some(x=>x.sql.startsWith("UPDATE auth_sessions SET revoked_at")));assert.ok(pool.calls.some(x=>x.sql.startsWith("UPDATE password_reset_tokens SET used_at")));});
});
test("expired or already-used reset token fails closed",async()=>{
 const pool=mockPool({reset:null});await withServer(pool,async url=>{const r=await fetch(url+"/api/v1/auth/password-reset/complete",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({reset_token:"a-valid-random-token-value-that-is-long-enough",new_password:"brand-new-strong-password-123"})});assert.equal(r.status,400);assert.equal(pool.calls.some(x=>x.sql.startsWith("UPDATE app_users SET password_hash")),false);});
});
