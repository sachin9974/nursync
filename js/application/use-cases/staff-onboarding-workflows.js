import {fetchOwnNursingStaff,listOwnStaffDocuments,uploadOwnStaffDocument,submitOwnStaffOnboarding,fetchStaffDashboardOnboarding} from "../../data/staff-onboarding-repository.js";
function requireStaff(profile){if(profile?.role!=="staff_nurse"||profile.is_active!==true||!profile.id||!profile.hospital_id)throw new Error("Only an active Staff Nurse linked to a hospital can use onboarding.");}
const DOCUMENT_TYPES=new Set(["identity_document","passport_photo","class_10_certificate","class_12_certificate","qualification_certificate","nursing_marksheet","nursing_registration","experience_certificate","relieving_letter","course_certificate","other"]);
const IMAGE_TYPES=new Set(["image/jpeg","image/png"]);
const FILE_TYPES=new Set(["application/pdf",...IMAGE_TYPES]);
function validateDocumentUpload({profile,staffId,type,file,path}){
 if(!staffId||!file||typeof path!=="string")throw new Error("Document upload details are incomplete.");
 if(!DOCUMENT_TYPES.has(type))throw new Error("Unsupported staff document type.");
 const parts=path.split("/");
 if(parts.length!==4||parts[0]!==profile.hospital_id||parts[1]!==staffId||parts[2]!==type)throw new Error("Document upload scope mismatch.");
 const extension=String(file.name||"").split(".").pop().toLowerCase();
 const expectedExtensions=file.type==="application/pdf"?["pdf"]:file.type==="image/jpeg"?["jpg","jpeg"]:file.type==="image/png"?["png"]:[];
 if(!FILE_TYPES.has(file.type)||!expectedExtensions.includes(extension))throw new Error("Only matching PDF, JPG or PNG documents are allowed.");
 if(type==="passport_photo"&&!IMAGE_TYPES.has(file.type))throw new Error("Passport photo must be a JPG or PNG image.");
 if(!Number.isFinite(file.size)||file.size<=0||file.size>5*1024*1024)throw new Error("Document must be between 1 byte and 5 MB.");
 if(!/^\d{13}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(pdf|jpg|jpeg|png)$/i.test(parts[3]))throw new Error("Document filename is invalid.");
}
async function getOwnStaffId({supabase,profile,staffId}){const ownStaff=await fetchOwnNursingStaff({supabase,userId:profile.id,hospitalId:profile.hospital_id});if(staffId&&staffId!==ownStaff.id)throw new Error("Staff document access is limited to your own linked staff record.");return ownStaff.id;}
export async function getOwnNursingStaff({supabase,profile}){requireStaff(profile);return fetchOwnNursingStaff({supabase,userId:profile.id,hospitalId:profile.hospital_id});}
export async function getOwnStaffDocuments({supabase,profile,staffId}){requireStaff(profile);const ownStaffId=await getOwnStaffId({supabase,profile,staffId});return listOwnStaffDocuments({supabase,hospitalId:profile.hospital_id,staffId:ownStaffId});}
export async function uploadOwnDocument({supabase,profile,staffId,type,file,path}){requireStaff(profile);validateDocumentUpload({profile,staffId,type,file,path});const ownStaffId=await getOwnStaffId({supabase,profile,staffId});await uploadOwnStaffDocument({supabase,hospitalId:profile.hospital_id,staffId:ownStaffId,type,file,path});}
export async function submitOwnOnboarding({supabase,profile,body}){requireStaff(profile);if(body?.hospital_id&&body.hospital_id!==profile.hospital_id)throw new Error("Onboarding hospital scope mismatch.");return submitOwnStaffOnboarding({supabase,body});}
export async function getStaffDashboardOnboarding({supabase,profile}){requireStaff(profile);return fetchStaffDashboardOnboarding({supabase,userId:profile.id,hospitalId:profile.hospital_id});}
