import test from "node:test";
import assert from "node:assert/strict";
import { createNurSyncServer } from "../src/server.js";
import { hashPassword } from "../src/security.js";
async function withServer(options,run){const server=createNurSyncServer(options);await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));const address=server.address();try{await run(`http://127.0.0.1:${address.port}`);}finally{await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}}
test("liveness works without internet",async()=>withServer({},async base=>{const r=await fetch(base+"/health/live");assert.equal(r.status,200);assert.equal((await r.json()).status,"live");}));
test("readiness fails closed without configured database",async()=>withServer({readiness:()=>true},async base=>{const r=await fetch(base+"/health/ready");assert.equal(r.status,503);}));
test("readiness succeeds only with configured pool and healthy dependencies",async()=>withServer({pool:{},readiness:()=>true},async base=>{const r=await fetch(base+"/health/ready");assert.equal(r.status,200);}));
test("readiness exceptions fail closed",async()=>withServer({pool:{},readiness:()=>{throw Error("db down");}},async base=>{assert.equal((await fetch(base+"/health/ready")).status,503);}));
test("unknown routes and unsupported health methods are rejected",async()=>withServer({},async base=>{assert.equal((await fetch(base+"/unknown")).status,503);assert.equal((await fetch(base+"/health/live",{method:"POST"})).status,503);}));

test("password change verifies current password, stores a new hash, and revokes other sessions",async()=>{
 const oldHash=await hashPassword("old-password-strong-123");const calls=[];
 const user={id:"11111111-1111-4111-8111-111111111111",hospital_id:"22222222-2222-4222-8222-222222222222",email:"admin@hospital.local",full_name:"Hospital Admin",role:"hospital_admin"};
 const pool={
  async query(sql,params){if(sql.includes("FROM auth_sessions s JOIN app_users"))return {rows:[user],rowCount:1};throw new Error("Unexpected pool query: "+sql);},
  async connect(){return {async query(sql,params){calls.push({sql,params});if(sql==="SELECT password_hash FROM app_users WHERE id=$1 AND hospital_id=$2 AND is_active=true FOR UPDATE")return {rows:[{password_hash:oldHash}],rowCount:1};return {rows:[],rowCount:1};},release(){}};}
 };
 const config={sessionSecret:"this-is-a-test-secret-that-is-at-least-thirty-two-bytes",sessionHours:12};
 await withServer({pool,config},async base=>{
  const denied=await fetch(base+"/api/v1/auth/change-password",{method:"POST",headers:{authorization:"Bearer test-session-token","content-type":"application/json"},body:JSON.stringify({current_password:"wrong-password",new_password:"new-password-strong-456"})});
  assert.equal(denied.status,401);
  const accepted=await fetch(base+"/api/v1/auth/change-password",{method:"POST",headers:{authorization:"Bearer test-session-token","content-type":"application/json"},body:JSON.stringify({current_password:"old-password-strong-123",new_password:"new-password-strong-456"})});
  assert.equal(accepted.status,200);assert.equal((await accepted.json()).other_sessions_revoked,true);
 });
 assert.equal(calls.filter(x=>x.sql.startsWith("UPDATE app_users SET password_hash")).length,1);
 assert.equal(calls.filter(x=>x.sql.startsWith("UPDATE auth_sessions SET revoked_at")).length,1);
 assert.equal(calls.filter(x=>x.sql.includes("account.password_changed")).length,1);
});

test("login rate limit applies to the account and client address",async()=>{
 let attempts=0;const pool={async query(){attempts++;return {rows:[],rowCount:0};}};
 await withServer({pool},async base=>{
  for(let i=0;i<10;i++){const r=await fetch(base+"/api/v1/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:"limit-test@hospital.local",password:"wrong-password"})});assert.equal(r.status,401);}
  const blocked=await fetch(base+"/api/v1/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:"limit-test@hospital.local",password:"wrong-password"})});
  assert.equal(blocked.status,429);assert.equal(attempts,10);
 });
});

test("database uniqueness conflicts return HTTP 409 without leaking SQL details",async()=>{
 const user={id:"11111111-1111-4111-8111-111111111111",hospital_id:"22222222-2222-4222-8222-222222222222",email:"admin@hospital.local",full_name:"Hospital Admin",role:"hospital_admin"};
 const pool={async query(sql){if(sql.includes("FROM auth_sessions s JOIN app_users"))return {rows:[user],rowCount:1};const error=new Error("duplicate key value violates unique constraint secret_constraint");error.code="23505";throw error;}};
 await withServer({pool,config:{sessionSecret:"this-is-a-test-secret-that-is-at-least-thirty-two-bytes",sessionHours:12}},async base=>{
  const r=await fetch(base+"/api/v1/hospital",{headers:{authorization:"Bearer conflict-test-token"}});
  assert.equal(r.status,409);assert.deepEqual(await r.json(),{error:"conflict"});
 });
});

test("invitation acceptance rejects weak passwords before database access",async()=>{
 let databaseCalls=0;
 const pool={connect(){databaseCalls++;throw new Error("database should not be reached");}};
 await withServer({pool,repo:{}},async base=>{
  const r=await fetch(base+"/api/v1/invitations/accept",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({invite_token:"a".repeat(43),password:"short"})});
  assert.equal(r.status,400);assert.deepEqual(await r.json(),{error:"invalid_password"});
 });
 assert.equal(databaseCalls,0);
});
