import { assertRolePolicy } from "../../core/authorization.js?v=20261223-ward-patient-read-1";
import {fetchPatientDirectory,fetchAdmissionWorkspace,insertPatient,insertAdmission} from "../../data/patient-repository.js";
function requireHospital(profile,policyId){assertRolePolicy(policyId,profile);}
export async function getPatientDirectory({supabase,profile}){requireHospital(profile,profile?.role==="staff_nurse"?"patients.assigned.read":"patients.read");return fetchPatientDirectory({supabase,hospitalId:profile.hospital_id});}
export async function getAdmissionWorkspace({supabase,profile}){requireHospital(profile,"patients.write");return fetchAdmissionWorkspace({supabase,hospitalId:profile.hospital_id});}
export async function registerPatient({supabase,profile,payload}){requireHospital(profile,"patients.write");if(payload.hospital_id!==profile.hospital_id)throw new Error("Patient hospital scope mismatch.");await insertPatient({supabase,payload});}
export async function admitPatient({supabase,profile,payload}){requireHospital(profile,"patients.write");if(payload.hospital_id!==profile.hospital_id)throw new Error("Admission hospital scope mismatch.");await insertAdmission({supabase,payload});}
