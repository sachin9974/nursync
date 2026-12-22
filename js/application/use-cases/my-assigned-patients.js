import {fetchMyAssignedPatients} from "../../data/my-assigned-patients-repository.js";
export async function getMyAssignedPatients({supabase,profile}){if(profile?.role!=="staff_nurse"||profile.is_active!==true||!profile.hospital_id)throw new Error("Only an active Staff Nurse can view their assigned patients.");return fetchMyAssignedPatients({supabase,hospitalId:profile.hospital_id});}
