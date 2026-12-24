import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const read=p=>readFile(new URL(p,import.meta.url),"utf8");
test("compose exposes only TLS gateway on configured LAN IP and keeps DB private",async()=>{
 const c=await read("../compose.yaml");
 assert.match(c,/NURSYNC_LAN_BIND_IP/);assert.match(c,/443:443/);assert.match(c,/internal: true/);
 assert.doesNotMatch(c,/5432:/);assert.match(c,/nursync-private/);
});
test("installer requires explicit secret configuration and runs migration before app",async()=>{
 const s=await read("../install.sh");assert.match(s,/chmod 600/);assert.match(s,/npm run migrate/);assert.match(s,/npm run bootstrap-admin/);
});
test("backup workflow encrypts with age and restore requires identity key",async()=>{
 const b=await read("../backup.sh"),r=await read("../restore.sh");
 assert.match(b,/age -r/);assert.match(r,/AGE_IDENTITY_FILE/);assert.match(r,/age -d/);
});
test("TLS gateway uses internal CA and reverse proxy",async()=>{const c=await read("../Caddyfile");assert.match(c,/tls internal/);assert.match(c,/reverse_proxy nursync:8080/);});
