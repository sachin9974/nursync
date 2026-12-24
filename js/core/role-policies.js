/**
 * UI policy metadata only. Backend RLS and trusted Edge Functions remain
 * the authorization source of truth.
 */
export const NURSYNC_ROLE_POLICIES=Object.freeze([
 {id:"dashboard.view",allowedRoles:["super_admin","hospital_admin","hr_manager","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge","staff_nurse"]},
 {id:"super-admin.aggregate.read",allowedRoles:["super_admin"]},
 {id:"attendance.self.read",allowedRoles:["staff_nurse","ward_incharge"]},
 {id:"attendance.hospital.read",allowedRoles:["hr_manager","hospital_admin","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent"]},
 {id:"attendance.check-in",allowedRoles:["staff_nurse","ward_incharge"]},
 {id:"attendance.review",allowedRoles:["hospital_admin","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent"]},
 {id:"patients.read",allowedRoles:["hospital_admin","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge"]},
 {id:"patients.assigned.read",allowedRoles:["staff_nurse"]},
 {id:"patients.write",allowedRoles:["hospital_admin"]},
 {id:"patients.purge",allowedRoles:["hospital_admin"]},
 {id:"patients.delete",allowedRoles:["hospital_admin"]},
 {id:"patient-assignment.manage",allowedRoles:["ward_incharge"]},
 {id:"nursing-structure.read",allowedRoles:["hospital_admin","hr_manager","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge","staff_nurse"]},
 {id:"nursing-structure.page.access",allowedRoles:["hospital_admin"]},
 {id:"nursing-structure.manage",allowedRoles:["hospital_admin"]},
 {id:"staff-ward-assignment.manage",allowedRoles:["ward_incharge"]},
 {id:"duty-roster.read",allowedRoles:["hospital_admin","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge","staff_nurse"]},
 {id:"duty-roster.write",allowedRoles:["hospital_admin","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge"]},
 {id:"staff.onboarding",allowedRoles:["staff_nurse"]},
 {id:"staff.documents.manage",allowedRoles:["hr_manager","hospital_admin"]},
 {id:"staff.profile.read",allowedRoles:["hr_manager"]},
 {id:"employee-reservations.manage",allowedRoles:["hr_manager","hospital_admin"]},
 {id:"nursing-superintendent.invitations.manage",allowedRoles:["nursing_superintendent"]},
 {id:"hospital-admin.invitations.manage",allowedRoles:["hospital_admin"]},
 {id:"handover.create",allowedRoles:["staff_nurse"]},
 {id:"handover.leadership.read",allowedRoles:["hospital_admin","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge"]}
].map(policy=>Object.freeze({id:policy.id,allowedRoles:Object.freeze([...policy.allowedRoles])})));
