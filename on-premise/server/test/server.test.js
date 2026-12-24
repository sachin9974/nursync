import test from "node:test";
import assert from "node:assert/strict";
import { createNurSyncServer } from "../src/server.js";
async function withServer(options,run){const server=createNurSyncServer(options);await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));const address=server.address();try{await run(`http://127.0.0.1:${address.port}`);}finally{await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}}
test("liveness works without internet",async()=>withServer({},async base=>{const r=await fetch(base+"/health/live");assert.equal(r.status,200);assert.equal((await r.json()).status,"live");}));
test("readiness fails closed without configured database",async()=>withServer({readiness:()=>true},async base=>{const r=await fetch(base+"/health/ready");assert.equal(r.status,503);}));
test("readiness succeeds only with configured pool and healthy dependencies",async()=>withServer({pool:{},readiness:()=>true},async base=>{const r=await fetch(base+"/health/ready");assert.equal(r.status,200);}));
test("readiness exceptions fail closed",async()=>withServer({pool:{},readiness:()=>{throw Error("db down");}},async base=>{assert.equal((await fetch(base+"/health/ready")).status,503);}));
test("unknown routes and unsupported health methods are rejected",async()=>withServer({},async base=>{assert.equal((await fetch(base+"/unknown")).status,404);assert.equal((await fetch(base+"/health/live",{method:"POST"})).status,404);}));
