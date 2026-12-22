import {fetchNursingStructure,saveStructureEntity,toggleStructureEntity} from "../../data/nursing-structure-repository.js";
const ROLES=["hospital_admin","nursing_superintendent","deputy_superintendent","nursing_supervisor","ward_incharge","staff_nurse","hr_manager"];
const MANAGERS=["hospital_admin","nursing_superintendent","deputy_superintendent","nursing_supervisor"];
function requireRole(profile,write=false){if(!profile?.id||profile.is_active!==true||!profile.hospital_id||!ROLES.includes(profile.role))throw new Error("This account cannot access nursing structure data.");if(write&&!MANAGERS.includes(profile.role))throw new Error("This role has view-only nursing structure access.");}
export async function getNursingStructure({supabase,profile}){requireRole(profile);return fetchNursingStructure({supabase,hospitalId:profile.hospital_id});}
export async function saveNursingStructure({supabase,profile,entity,id,payload,previousRoomId}){requireRole(profile,true);if(payload.hospital_id!==profile.hospital_id)throw new Error("Hospital scope mismatch.");return saveStructureEntity({supabase,hospitalId:profile.hospital_id,entity,id,payload,previousRoomId});}
export async function changeNursingStructureStatus({supabase,profile,entity,id,isActive}){requireRole(profile,true);return toggleStructureEntity({supabase,hospitalId:profile.hospital_id,entity,id,isActive});}
