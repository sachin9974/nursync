import { assertRolePolicy } from "../../core/authorization.js";
import {listHospitalStaffDocuments,fetchStaffDocumentsForReview,reviewStaffDocument,listStaffProfileDocuments,fetchHrStaffProfile,fetchPendingStaffProfiles,createStaffDocumentPreviewUrl} from "../../data/hr-staff-repository.js";
const HR_ROLES=["hr_manager","hospital_admin"];
function requireHr(profile){assertRolePolicy("staff.documents.manage",profile);}
export async function getHospitalStaffDocuments({supabase,profile}){requireHr(profile);return listHospitalStaffDocuments({supabase,hospitalId:profile.hospital_id});}
export async function getStaffDocumentsForReview({supabase,profile,staffId}){requireHr(profile);if(!staffId)throw new Error("Staff record ID is required.");return fetchStaffDocumentsForReview({supabase,hospitalId:profile.hospital_id,staffId});}
export async function verifyStaffDocument({supabase,profile,documentId,status,remarks}){requireHr(profile);if(!documentId||!["verified","rejected","correction_required"].includes(status))throw new Error("Invalid document review decision.");if(["rejected","correction_required"].includes(status)&&!String(remarks||"").trim())throw new Error("Remarks are required for this decision.");await reviewStaffDocument({supabase,documentId,status,remarks});}
export async function getHrStaffProfile({supabase,profile,staffId}){assertRolePolicy("staff.profile.read",profile);return fetchHrStaffProfile({supabase,hospitalId:profile.hospital_id,staffId});}
export async function getHrStaffProfileDocuments({supabase,profile,staffId}){if(profile?.role!=="hr_manager"||profile.is_active!==true||!profile.hospital_id)throw new Error("Only the active HR Manager can view individual Nursing Profiles.");return listStaffProfileDocuments({supabase,hospitalId:profile.hospital_id,staffId});}

export async function getPendingStaffProfileReviews({supabase,profile}){requireHr(profile);return fetchPendingStaffProfiles({supabase,hospitalId:profile.hospital_id});}
export async function getStaffProfilePreviewUrl({supabase,profile,filePath}){requireHr(profile);if(typeof filePath!=="string"||!filePath.startsWith(profile.hospital_id+"/"))throw new Error("Document path is outside the authenticated hospital.");return createStaffDocumentPreviewUrl({supabase,filePath});}
