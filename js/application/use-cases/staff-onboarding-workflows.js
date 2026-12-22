import {fetchOwnNursingStaff,listOwnStaffDocuments,uploadOwnStaffDocument,submitOwnStaffOnboarding,fetchStaffDashboardOnboarding} from "../../data/staff-onboarding-repository.js";
function requireStaff(profile){if(profile?.role!=="staff_nurse"||profile.is_active!==true||!profile.id||!profile.hospital_id)throw new Error("Only an active Staff Nurse linked to a hospital can use onboarding.");}
export async function getOwnNursingStaff({supabase,profile}){requireStaff(profile);return fetchOwnNursingStaff({supabase,userId:profile.id,hospitalId:profile.hospital_id});}
export async function getOwnStaffDocuments({supabase,profile,staffId}){requireStaff(profile);if(!staffId)throw new Error("Linked staff record is required.");return listOwnStaffDocuments({supabase,hospitalId:profile.hospital_id,staffId});}
export async function uploadOwnDocument({supabase,profile,staffId,type,file,path}){requireStaff(profile);if(!staffId||!file||!path.startsWith(profile.hospital_id+"/"+staffId+"/"))throw new Error("Document upload scope mismatch.");await uploadOwnStaffDocument({supabase,hospitalId:profile.hospital_id,staffId,type,file,path});}
export async function submitOwnOnboarding({supabase,profile,body}){requireStaff(profile);if(body?.hospital_id&&body.hospital_id!==profile.hospital_id)throw new Error("Onboarding hospital scope mismatch.");return submitOwnStaffOnboarding({supabase,body});}

export async function getStaffDashboardOnboarding({supabase,profile}){requireStaff(profile);return fetchStaffDashboardOnboarding({supabase,userId:profile.id,hospitalId:profile.hospital_id});}
