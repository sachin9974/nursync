import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const read=p=>readFile(new URL(p,import.meta.url),"utf8");
test("Phase 5 runtime has health gates and local API routes behind authentication",async()=>{
 const server=await read("../../on-premise/server/src/server.js");
 const routes=await read("../../on-premise/server/src/clinical-routes.js");
 assert.match(server,/health\/live/);assert.match(server,/health\/ready/);assert.match(server,/not_ready/);
 assert.match(server,/auth\/login/);assert.match(server,/findSession/);
 assert.match(routes,/requireRoles/);assert.match(routes,/hospital_id/);assert.match(routes,/patient-assignments/);
});
test("container is non-root and only the LAN TLS gateway publishes a port",async()=>{
 const docker=await read("../../on-premise/Dockerfile");const compose=await read("../../on-premise/compose.yaml");
 assert.match(docker,/USER node/);assert.match(compose,/NURSYNC_LAN_BIND_IP/);assert.match(compose,/443:443/);
 assert.doesNotMatch(compose,/5432:/);assert.doesNotMatch(compose,/8080:/);
});
test("Phase 5 deployment documentation retains explicit clinical release gate",async()=>{
 const docs=await read("../../docs/deployment/phase-5-runtime-package.md");
 assert.match(docs,/not yet approved for clinical use/i);assert.match(docs,/Do not use for patient care/i);
});
