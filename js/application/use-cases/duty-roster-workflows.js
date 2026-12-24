import { assertRolePolicy } from "../../core/authorization.js";
import { listRosterAttendanceForDate } from "../../data/attendance-repository.js";
import {listAssignedWardIds,listRosterDepartments,listRosterWards,listRosterShifts,listRosterStaff,listDutyRoster,saveDutyRosterEntry,listStaffRosterWards} from "../../data/duty-roster-repository.js";
function requireProfile(profile,policyId="duty-roster.read"){assertRolePolicy(policyId,profile);}
export async function getAssignedWardIds(args){requireProfile(args.profile);if(args.profile.role!=="ward_incharge")throw new Error("Only Ward Incharge can read assigned ward scope.");return listAssignedWardIds({supabase:args.supabase,hospitalId:args.profile.hospital_id,profileId:args.profile.id});}
export async function getRosterDepartments(args){requireProfile(args.profile);if(args.profile.role==="staff_nurse")return [];return listRosterDepartments({supabase:args.supabase,hospitalId:args.profile.hospital_id});}
export async function getRosterWards(args){requireProfile(args.profile);if(args.profile.role==="staff_nurse")return [];if(args.profile.role==="ward_incharge"&&!args.wardIds?.length)return [];return listRosterWards({supabase:args.supabase,hospitalId:args.profile.hospital_id,wardIds:args.profile.role==="ward_incharge"?args.wardIds:null});}
export async function getRosterShifts(args){requireProfile(args.profile);return listRosterShifts({supabase:args.supabase,hospitalId:args.profile.hospital_id});}
export async function getRosterStaff(args){requireProfile(args.profile);if(args.profile.role==="ward_incharge"&&!args.wardIds?.length)return [];return listRosterStaff({supabase:args.supabase,hospitalId:args.profile.hospital_id,userId:args.profile.role==="staff_nurse"?args.profile.id:null,wardIds:args.profile.role==="ward_incharge"?args.wardIds:null,todayKey:args.todayKey});}
export async function getDutyRosterEntries(args){requireProfile(args.profile);if(args.profile.role==="ward_incharge"&&!args.wardIds?.length)return [];let staffId=null;if(args.profile.role==="staff_nurse"){const linked=await listRosterStaff({supabase:args.supabase,hospitalId:args.profile.hospital_id,userId:args.profile.id});if(!linked.length)return [];staffId=linked[0].id;}return listDutyRoster({supabase:args.supabase,hospitalId:args.profile.hospital_id,staffId,wardIds:args.profile.role==="ward_incharge"?args.wardIds:null,startDate:args.startDate,endDate:args.endDate});}
export async function saveDutyRosterWorkflow(args){requireProfile(args.profile,"duty-roster.write");const {profile}=args;const wardIds=profile.role==="ward_incharge"?args.wardIds:null;if(profile.role==="ward_incharge"&&(!Array.isArray(wardIds)||!wardIds.length))throw new Error("No assigned ward scope is available for this Ward Incharge.");let payload=args.payload;if(payload){if(payload.hospital_id&&payload.hospital_id!==profile.hospital_id)throw new Error("Duty roster payload belongs to another hospital.");if(!payload.staff_id||!payload.shift_id||!/^\d{4}-\d{2}-\d{2}$/.test(payload.duty_date)||Number.isNaN(Date.parse(payload.duty_date+"T00:00:00Z")))throw new Error("Staff, shift and a valid duty date are required.");if(profile.role==="ward_incharge"&&(!payload.ward_id||!wardIds.includes(payload.ward_id)))throw new Error("Ward Incharge can only assign duty inside an assigned ward.");const [staff,shifts,wards]=await Promise.all([listRosterStaff({supabase:args.supabase,hospitalId:profile.hospital_id,wardIds,todayKey:payload.duty_date}),listRosterShifts({supabase:args.supabase,hospitalId:profile.hospital_id}),payload.ward_id?listRosterWards({supabase:args.supabase,hospitalId:profile.hospital_id,wardIds:profile.role==="ward_incharge"?wardIds:null}):Promise.resolve([])]);if(!staff.some(item=>item.id===payload.staff_id))throw new Error("Staff Nurse is not active or does not belong to the allowed hospital/ward scope.");if(!shifts.some(item=>item.id===payload.shift_id))throw new Error("Shift does not belong to this hospital.");if(payload.ward_id&&!wards.some(item=>item.id===payload.ward_id))throw new Error("Ward does not belong to this hospital.");payload={...payload,hospital_id:profile.hospital_id};}return saveDutyRosterEntry({supabase:args.supabase,hospitalId:profile.hospital_id,recordId:args.recordId,payload,wardIds});}

export async function getStaffRosterWards(args){requireProfile(args.profile);if(args.profile.role!=="staff_nurse")throw new Error("Only Staff Nurse can load personal roster ward labels.");return listStaffRosterWards({supabase:args.supabase,hospitalId:args.profile.hospital_id,wardIds:args.wardIds});}

export async function getRosterAttendanceRows(args) {
  requireProfile(args.profile);
  if (args.profile.role !== "ward_incharge") {
    throw new Error("Only Ward Incharge can read assigned-ward attendance.");
  }
  return listRosterAttendanceForDate({
    supabase: args.supabase,
    hospitalId: args.profile.hospital_id,
    dateKey: args.dateKey
  });
}
