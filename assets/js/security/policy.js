export const ROLES=Object.freeze(["super_admin","hospital_admin","hr_manager","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge","staff_nurse"]);
export function evaluatePolicy({role,permission,policy}){if(!ROLES.includes(role))return false;if(role==="super_admin"&&permission!=="hospital.aggregate.read")return false;return policy?.[role]?.includes(permission)===true}
// Client-side policy is a visibility/UX aid only. Every permission must also be enforced server-side and by database RLS.
