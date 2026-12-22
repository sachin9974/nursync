import { assertRolePolicy } from "../../core/authorization.js";
import {fetchNursingStructure,saveStructureEntity,toggleStructureEntity} from "../../data/nursing-structure-repository.js";
function requireRole(profile,write=false){assertRolePolicy(write?"nursing-structure.manage":"nursing-structure.read",profile);}
export async function getNursingStructure({supabase,profile}){requireRole(profile);return fetchNursingStructure({supabase,hospitalId:profile.hospital_id});}
export async function saveNursingStructure({supabase,profile,entity,id,payload,previousRoomId}){requireRole(profile,true);if(payload.hospital_id!==profile.hospital_id)throw new Error("Hospital scope mismatch.");return saveStructureEntity({supabase,hospitalId:profile.hospital_id,entity,id,payload,previousRoomId});}
export async function changeNursingStructureStatus({supabase,profile,entity,id,isActive}){requireRole(profile,true);return toggleStructureEntity({supabase,hospitalId:profile.hospital_id,entity,id,isActive});}
