export const APPROVED_ROLES = Object.freeze([
  "super_admin", "hospital_admin", "hr_manager", "nursing_superintendent",
  "deputy_superintendent", "assistant_nursing_superintendent", "ward_incharge", "staff_nurse"
]);
const ROLE_SET = new Set(APPROVED_ROLES);
export function assertApprovedRole(role) {
  if (!ROLE_SET.has(role)) throw Object.assign(new Error("Role is not approved for NurSync"), { status: 403, code: "role_not_allowed" });
}
export function requireRoles(user, allowed) {
  if (!user) throw Object.assign(new Error("Authentication required"), { status: 401, code: "unauthorized" });
  if (!allowed.includes(user.role)) throw Object.assign(new Error("This role cannot perform this action"), { status: 403, code: "forbidden" });
}
export function requireHospital(user, hospitalId) {
  if (!user || user.hospital_id !== hospitalId) throw Object.assign(new Error("Hospital boundary violation"), { status: 404, code: "not_found" });
}
