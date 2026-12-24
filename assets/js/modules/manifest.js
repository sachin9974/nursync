export const MODULES=Object.freeze([
{id:"identity-membership",version:"1.0.0",dependencies:[],owner:"platform",layer:"domain"},
{id:"hospital-structure",version:"1.0.0",dependencies:["identity-membership"],owner:"hospital_admin",layer:"domain"},
{id:"patient-management",version:"1.0.0",dependencies:["hospital-structure"],owner:"hospital_admin",layer:"domain"},
{id:"hr-management",version:"1.0.0",dependencies:["identity-membership"],owner:"hr_manager",layer:"domain"},
{id:"nursing-profile",version:"1.0.0",dependencies:["hr-management"],owner:"hr_manager",layer:"domain"},
{id:"duty-roster",version:"1.0.0",dependencies:["identity-membership","hospital-structure"],owner:"ward_incharge",layer:"domain"},
{id:"attendance",version:"1.0.0",dependencies:["identity-membership"],owner:"staff_member",layer:"domain"},
{id:"nursing-operations",version:"1.0.0",dependencies:["hospital-structure","duty-roster"],owner:"nursing_leadership",layer:"domain"},
{id:"nursing-handover",version:"1.0.0",dependencies:["patient-management","nursing-operations"],owner:"nursing_staff",layer:"domain"},
{id:"approvals",version:"1.0.0",dependencies:["identity-membership"],owner:"designated_approver",layer:"application"},
{id:"dashboard-read-models",version:"1.0.0",dependencies:["patient-management","hr-management","attendance"],owner:"read_model",layer:"application"},
{id:"reports-audit",version:"1.0.0",dependencies:["identity-membership"],owner:"audit",layer:"application"}
].map(item=>Object.freeze({...item,dependencies:Object.freeze([...item.dependencies])})));
