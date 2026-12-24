import { createPolicyCatalog } from "./policy-catalog.js";
import { NURSYNC_ROLE_POLICIES } from "./role-policies.js?v=20261224-ward-incharge-attendance-1";

const catalog=createPolicyCatalog(NURSYNC_ROLE_POLICIES);

/**
 * Client-side authorization guard. This reduces accidental UI misuse only;
 * RLS and trusted Edge Functions must enforce the same permission server-side.
 */
export function assertRolePolicy(policyId,profile,{requireHospital=true}={}){
 if(!profile?.id||profile.is_active!==true)throw new Error("An active authenticated profile is required.");
 if(requireHospital&&!profile.hospital_id)throw new Error("An authenticated hospital context is required.");
 if(!catalog.evaluate(policyId,profile))throw new Error("This role is not authorized for "+policyId+".");
 return true;
}
export function canUseRolePolicy(policyId,profile){return Boolean(profile?.id&&profile.is_active===true&&catalog.evaluate(policyId,profile));}
