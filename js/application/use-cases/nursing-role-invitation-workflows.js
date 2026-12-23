import { assertRolePolicy } from "../../core/authorization.js";
import {listHospitalAdminNsInvitations,listNsCreatedRoleInvitations} from "../../data/nursing-role-invitation-repository.js";
export async function getHospitalAdminNsInvitations({supabase,profile}){assertRolePolicy("hospital-admin.invitations.manage",profile);return listHospitalAdminNsInvitations({supabase,hospitalId:profile.hospital_id});}
export async function getNsCreatedRoleInvitations({supabase,profile}){assertRolePolicy("nursing-superintendent.invitations.manage",profile);return listNsCreatedRoleInvitations({supabase});}
