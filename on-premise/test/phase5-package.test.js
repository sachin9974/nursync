import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const read=p=>readFile(new URL(p,import.meta.url),"utf8");
test("compose exposes only TLS gateway on configured LAN IP and keeps DB private",async()=>{
 const c=await read("../compose.yaml");
 assert.match(c,/NURSYNC_LAN_BIND_IP/);assert.match(c,/443:443/);assert.match(c,/internal: true/);
 assert.doesNotMatch(c,/5432:/);assert.match(c,/nursync-backend/);assert.match(c,/nursync-edge/);assert.match(c,/networks: \[nursync-backend, nursync-edge\]/);
});
test("installer requires explicit secret configuration and runs migration before app",async()=>{
 const s=await read("../install.sh");assert.match(s,/chmod 600/);assert.match(s,/npm run migrate/);assert.match(s,/npm run bootstrap-admin/);
});
test("backup workflow encrypts with age and restore requires identity key",async()=>{
 const b=await read("../backup.sh"),r=await read("../restore.sh");
 assert.match(b,/age -r/);assert.match(b,/gateway/);assert.match(b,/CADDY_OUT/);assert.match(r,/AGE_IDENTITY_FILE/);assert.match(r,/age -d/);assert.match(r,/CADDY_BACKUP/);assert.match(r,/tar -xzf/);assert.match(r,/health\/ready/);
});
test("TLS gateway uses internal CA and reverse proxy",async()=>{const c=await read("../Caddyfile");assert.match(c,/tls internal/);assert.match(c,/reverse_proxy nursync:8080/);assert.match(c,/header_up X-Real-IP/);});

test("LAN gateway serves the self-contained local web application with strict CSP",async()=>{
 const c=await read("../compose.yaml"),gateway=await read("../Caddyfile"),html=await read("../web/index.html");
 assert.match(c,/\.\/web:\/srv:ro/);assert.match(gateway,/root \* \/srv/);assert.match(gateway,/file_server/);
 assert.match(gateway,/Content-Security-Policy/);assert.match(gateway,/connect-src 'self'/);
 assert.match(html,/js\/app\.js/);assert.match(html,/styles\.css/);
});
test("local browser modules do not import cloud SDKs or external assets",async()=>{
 const app=await read("../web/js/app.js"),api=await read("../web/js/api.js"),auth=await read("../web/js/auth.js"),css=await read("../web/styles.css");
 assert.match(app,/renderDashboard/);assert.match(app,/renderTokenFlow/);
 assert.match(auth,/\/api\/v1\/auth\/login/);assert.match(api,/fetch\(path/);assert.doesNotMatch(app+api+auth,/supabase|esm\.sh|https:\/\//i);
 assert.match(css,/--blue:#2456A6/);
});
test("air-gapped bundle includes every required image and keeps secrets out of the bundle script",async()=>{
 const s=await read("../prepare-offline-bundle.sh"),install=await read("../install-offline.sh");
 for(const image of ["postgres:16-alpine","caddy:2-alpine","node:22-alpine","nursync/on-premise:$IMAGE_TAG"])assert.ok(s.includes(image));
 assert.match(s,/docker save/);assert.match(s,/sha256sum/);assert.match(install,/docker load/);assert.match(install,/sha256sum/);assert.match(install,/NURSYNC_SKIP_BUILD=true/);assert.doesNotMatch(s,/POSTGRES_PASSWORD|NURSYNC_SESSION_SECRET/);
});

test("every local account can reach password management through the shared navigation",async()=>{
 const app=await read("../web/js/app.js"),page=await read("../web/js/pages/account.js");
 assert.match(app,/\["account","My Account"\]/);assert.match(app,/account:renderAccount/);
 assert.match(page,/auth\/change-password/);assert.match(page,/confirm_password/);
});

test("bootstrap administrator details are one-time and are not retained in the runtime service",async()=>{
 const compose=await read("../compose.yaml"),bootstrap=await read("../server/src/bootstrap-admin.js"),install=await read("../install.sh");
 assert.doesNotMatch(compose,/NURSYNC_ADMIN_EMAIL|NURSYNC_ADMIN_NAME|NURSYNC_SUPER_ADMIN_EMAIL|NURSYNC_SUPER_ADMIN_NAME/);
 assert.ok(bootstrap.indexOf("const existing")<bootstrap.indexOf("process.env.NURSYNC_ADMIN_EMAIL"));
 assert.match(bootstrap,/super_admin/);assert.match(bootstrap,/optional Super Admin/);
 assert.match(install,/NURSYNC_ADMIN_EMAIL/);assert.match(install,/NURSYNC_SUPER_ADMIN_EMAIL/);assert.match(install,/npm run bootstrap-admin/);
});

test("daily backup timer invokes the Bash backup script with the correct interpreter",async()=>{
 const service=await read("../systemd/nursync-backup.service"),timer=await read("../systemd/nursync-backup.timer");
 assert.match(service,/ExecStart=\/bin\/bash .*backup\.sh/);assert.match(timer,/OnCalendar=.*02:00:00/);
});

test("first Hospital Admin password prompt disables terminal echo",async()=>{
 const bootstrap=await read("../server/src/bootstrap-admin.js");
 assert.match(bootstrap,/stdin\.setRawMode\(true\)/);assert.match(bootstrap,/stdin\.setRawMode\(false\)/);
});

test("local handover workspace includes patient-wise and common-ward structured fields",async()=>{
 const handover=await read("../web/js/pages/handover.js"),structure=await read("../web/js/pages/structure.js");
 for(const key of ["patient_condition","pending_tasks","medication_notes","equipment_status","important_medicine_notes","ward_common_notes"])assert.ok(handover.includes(key));
 assert.match(handover,/handover_payload/);assert.match(structure,/Room/);
});

test("schema migrations are serialized with a PostgreSQL advisory lock",async()=>{
 const migration=await read("../server/src/migrate.js");
 assert.match(migration,/pg_advisory_lock/);assert.match(migration,/pg_advisory_unlock/);
});

test("nursing leadership attendance page separates Staff Nurse and Ward Incharge records",async()=>{
 const attendance=await read("../web/js/pages/attendance.js");
 assert.match(attendance,/Staff Nurse attendance/);assert.match(attendance,/Ward Incharge attendance/);
 assert.match(attendance,/x\.role==="staff_nurse"/);assert.match(attendance,/x\.role==="ward_incharge"/);
});

test("patient census UI includes local search over visible patient rows",async()=>{
 const patients=await read("../web/js/pages/patients.js");
 assert.match(patients,/patient-search/);assert.ok(patients.includes("/api/v1/patients?q="));
});

test("application rollback verifies a local image, waits for readiness and never downgrades the database",async()=>{
 const rollback=await read("../rollback.sh"),compose=await read("../compose.yaml");
 assert.match(rollback,/docker image inspect/);assert.match(rollback,/health\/ready/);assert.match(rollback,/database is not rolled back/);
 assert.match(rollback,/--no-build/);assert.match(compose,/NURSYNC_IMAGE_TAG/);
});

test("installer waits for the local API readiness probe before returning success",async()=>{
 const install=await read("../install.sh");
 assert.match(install,/health\/ready/);assert.match(install,/NurSync did not become ready/);
});

test("sample environment quotes space-containing values for shell-loaded scripts",async()=>{
 const env=await read("../.env.example");
 assert.match(env,/NURSYNC_HOSPITAL_NAME='Local Hospital'/);assert.match(env,/NURSYNC_ADMIN_NAME='REPLACE_WITH_ADMIN_NAME'/);
});

test("patient allocation UI filters occupied beds and shows full ward location",async()=>{
 const patients=await read("../web/js/pages/patients.js");
 assert.match(patients,/filter\(x=>!x\.occupied\)/);assert.match(patients,/x\.floor/);assert.match(patients,/x\.room/);
});

test("roster workspace displays attendance status and supports refresh",async()=>{
 const roster=await read("../web/js/pages/roster.js");
 assert.match(roster,/attendanceStatus/);assert.match(roster,/Late — checked in/);assert.match(roster,/refresh-roster/);
});

test("release manifest requires an external minisign key and verifies signed checksums",async()=>{
 const s=await read("../release-manifest.sh");
 assert.match(s,/minisign -S/);assert.match(s,/minisign -Vm/);assert.match(s,/sha256sum -c/);
 assert.match(s,/SECRET_KEY/);assert.match(s,/PUBLIC_KEY/);assert.doesNotMatch(s,/BEGIN.*PRIVATE KEY/);
});
