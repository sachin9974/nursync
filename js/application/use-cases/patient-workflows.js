import {fetchPatientDirectory,fetchAdmissionWorkspace,insertPatient,insertAdmission} from "../../data/patient-repository.js";
const DIRECTORY_ROLES=["hospital_admin","nursing_superintendent","staff_nurse"];
const ADMISSION_ROLES=["hospital_admin","nursing_superintendent"];
function requireHospital(profile,roles){if(!profile?.id||profile.is_active!==true||!profile.hospital_id||!roles.includes(profile.role))throw new Error("Your role is not authorized for this hospital patient workflow.");}
export async function getPatientDirectory({supabase,profile}){requireHospital(profile,DIRECTORY_ROLES);return fetchPatientDirectory({supabase,hospitalId:profile.hospital_id});}
export async function getAdmissionWorkspace({supabase,profile}){requireHospital(profile,ADMISSION_ROLES);return fetchAdmissionWorkspace({supabase,hospitalId:profile.hospital_id});}
export async function registerPatient({supabase,profile,payload}){requireHospital(profile,ADMISSION_ROLES);if(payload.hospital_id!==profile.hospital_id)throw new Error("Patient hospital scope mismatch.");await insertPatient({supabase,payload});}
export async function admitPatient({supabase,profile,payload}){requireHospital(profile,ADMISSION_ROLES);if(payload.hospital_id!==profile.hospital_id)throw new Error("Admission hospital scope mismatch.");await insertAdmission({supabase,payload});}
