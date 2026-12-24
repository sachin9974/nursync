import { access, readFile } from "node:fs/promises";
const required=["index.html","assets/css/tokens.css","assets/css/app.css","assets/js/app.js","assets/js/core/runtime.js","assets/js/security/policy.js","docs/architecture/architecture.md","docs/workflows/workflows.md","docs/security/roles.md","docs/verification/20-gates.md"];
const failures=[];
for(const file of required){try{await access(file)}catch{failures.push("Missing: "+file)}}
const roles=await readFile("assets/js/security/policy.js","utf8");
const roleCount=[...roles.matchAll(/"([a-z_]+)"/g)].map(x=>x[1]).filter(x=>["super_admin","hospital_admin","hr_manager","nursing_superintendent","deputy_superintendent","nursing_supervisor","ward_incharge","staff_nurse"].includes(x)).length;
if(roleCount!==8)failures.push("Expected 8 role identifiers");
const gates=await readFile("docs/verification/20-gates.md","utf8");
if([...gates.matchAll(/^\|\s*\d{2}\s*\|/gm)].length!==20)failures.push("Expected 20 verification gates");
const arch=await readFile("docs/architecture/architecture.md","utf8");
if([...arch.matchAll(/^\d+\. /gm)].length!==12)failures.push("Expected 12 architecture combinations");
if(failures.length){for(const item of failures)console.error("FAIL:",item);process.exitCode=1}else console.log("PASS: fresh foundation structure; 8 roles; 12 architectures; 20 verification gates");
