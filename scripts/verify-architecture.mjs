import { access, readFile } from "node:fs/promises";
const required=["index.html","assets/css/tokens.css","assets/css/app.css","assets/js/app.js","assets/js/core/runtime.js","assets/js/core/container.js","assets/js/core/event-bus.js","assets/js/core/module-registry.js","assets/js/core/plugin-host.js","assets/js/core/workflow-engine.js","assets/js/core/ports.js","assets/js/modules/manifest.js","assets/js/security/policy.js","assets/js/security/tenant-access.js","assets/js/modules/tenant-control-plane.js","docs/architecture/architecture.md","docs/architecture/phase-1-foundation.md","docs/workflows/workflows.md","docs/security/roles.md","docs/verification/20-gates.md","tests/phase-1.test.js","tests/phase-2.test.js"];
const failures=[];
for(const file of required){try{await access(file)}catch{failures.push("Missing: "+file)}}
const policy=await readFile("assets/js/security/policy.js","utf8");
const roleBlock=policy.match(/export const ROLES=Object\.freeze\(\[([\s\S]*?)\]\)/);
const roleCount=roleBlock?[...roleBlock[1].matchAll(/"([a-z_]+)"/g)].length:0;
if(roleCount!==8)failures.push("Expected exactly 8 role identifiers in the ROLES registry");
const gates=await readFile("docs/verification/20-gates.md","utf8");
if([...gates.matchAll(/^\|\s*\d{2}\s*\|/gm)].length!==20)failures.push("Expected 20 verification gates");
const arch=await readFile("docs/architecture/architecture.md","utf8");
const architectureSection=arch.split("## Five implementation phases")[0];
if([...architectureSection.matchAll(/^\d+\. /gm)].length!==12)failures.push("Expected 12 architecture combinations");
const manifest=await readFile("assets/js/modules/manifest.js","utf8");
if([...manifest.matchAll(/id:"[a-z-]+"/g)].length!==12)failures.push("Expected 12 business module descriptors");
if(failures.length){for(const item of failures)console.error("FAIL:",item);process.exitCode=1}else console.log("PASS: foundation + tenant control plane structure; 8 roles; 12 architectures; 12 modules; 20 verification gates");
