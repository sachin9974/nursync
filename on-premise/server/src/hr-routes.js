import { writeAudit } from "./audit.js";
import { requireRoles } from "./authorization.js";
import { readJson, sendJson } from "./http.js";

const HR = ["hr_manager"];
const LEAVE_REVIEWERS = ["hr_manager","nursing_superintendent","deputy_superintendent"];
const DOCUMENT_TYPES = new Set(["identity_proof","passport_photo","class_10_marksheet","class_12_marksheet","nursing_qualification_certificate","nursing_marksheet","nursing_registration_certificate","experience_certificate","relieving_letter","other"]);
const MIME_TYPES = new Set(["application/pdf","image/jpeg","image/png"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
function validDate(value){if(typeof value!=="string"||!DATE.test(value))return false;const d=new Date(value+"T00:00:00Z");return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;}
function cleanFileName(value){return String(value??"").split(/[\\/]/).pop().replace(/[^A-Za-z0-9._ -]/g,"_").slice(0,180);}
function hasMagic(buffer,mime){
 if(mime==="application/pdf")return buffer.subarray(0,5).toString()==="%PDF-";
 if(mime==="image/jpeg")return buffer.length>3&&buffer[0]===0xff&&buffer[1]===0xd8&&buffer[2]===0xff;
 if(mime==="image/png")return buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 return false;
}
async function audit(pool,user,action,type,id,metadata={}){const c=await pool.connect();try{await c.query("BEGIN");await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action,entityType:type,entityId:id,metadata});await c.query("COMMIT");}catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}}

export async function handleHrRoute({request,response,user,pool,pathname}){
 if(pathname==="/api/v1/hr/employee-ids/reserve"&&request.method==="POST"){
  requireRoles(user,HR);
  const c=await pool.connect();
  try{
   await c.query("BEGIN");
   const hospital=await c.query("SELECT hospital_code FROM hospitals WHERE id=$1",[user.hospital_id]);
   if(!hospital.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"hospital_not_found"});return true;}
   const counter=await c.query("INSERT INTO employee_id_counters(hospital_id,last_value) VALUES($1,1) ON CONFLICT(hospital_id) DO UPDATE SET last_value=employee_id_counters.last_value+1 RETURNING last_value",[user.hospital_id]);
   const employeeId="NUR-"+hospital.rows[0].hospital_code+"-"+new Intl.DateTimeFormat("en",{timeZone:"Asia/Kolkata",year:"2-digit"}).format(new Date())+"-"+String(counter.rows[0].last_value).padStart(4,"0");
   const reserved=await c.query("INSERT INTO employee_id_reservations(hospital_id,employee_id,reserved_by) VALUES($1,$2,$3) RETURNING id,employee_id,status,reserved_at",[user.hospital_id,employeeId,user.id]);
   await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"hr.employee_id_reserved",entityType:"employee_id_reservation",entityId:reserved.rows[0].id});
   await c.query("COMMIT");sendJson(response,201,{data:reserved.rows[0]});return true;
  }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
 }
 if(pathname==="/api/v1/hr/my-employee-id"&&request.method==="GET"){
  requireRoles(user,["staff_nurse"]);
  const r=await pool.query("SELECT employee_id FROM employee_id_reservations WHERE hospital_id=$1 AND linked_user_id=$2 AND status='linked' LIMIT 1",[user.hospital_id,user.id]);
  sendJson(response,200,{data:r.rows[0]??null});return true;
 }
 if(pathname==="/api/v1/hr/employee-ids"&&request.method==="GET"){
  requireRoles(user,HR);
  const r=await pool.query("SELECT r.id,r.employee_id,r.status,r.reserved_at,r.linked_at,u.full_name linked_employee FROM employee_id_reservations r LEFT JOIN app_users u ON u.id=r.linked_user_id AND u.hospital_id=r.hospital_id WHERE r.hospital_id=$1 ORDER BY r.reserved_at DESC LIMIT 300",[user.hospital_id]);
  sendJson(response,200,{data:r.rows});return true;
 }
 if(pathname==="/api/v1/hr/employee-ids/assign"&&request.method==="POST"){
  requireRoles(user,HR);const b=await readJson(request);const userId=String(b.user_id??"");const employeeId=String(b.employee_id??"").trim();
  if(!UUID.test(userId)||!/^NUR-[A-Z0-9_-]{2,24}-\d{2}-\d{4,}$/.test(employeeId)){sendJson(response,400,{error:"invalid_employee_id_assignment"});return true;}
  const c=await pool.connect();try{await c.query("BEGIN");
   const target=await c.query("SELECT id FROM app_users WHERE id=$1 AND hospital_id=$2 AND role='staff_nurse' AND is_active=true",[userId,user.hospital_id]);
   if(!target.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"staff_nurse_not_found"});return true;}
   const r=await c.query("UPDATE employee_id_reservations SET status='linked',linked_user_id=$1,linked_at=now() WHERE hospital_id=$2 AND employee_id=$3 AND status='reserved' AND linked_user_id IS NULL RETURNING id,employee_id,status,linked_at",[userId,user.hospital_id,employeeId]);
   if(!r.rowCount){await c.query("ROLLBACK");sendJson(response,409,{error:"employee_id_not_available"});return true;}
   await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"hr.employee_id_assigned",entityType:"employee_id_reservation",entityId:r.rows[0].id,metadata:{employee_id:employeeId,user_id:userId}});
   await c.query("COMMIT");sendJson(response,200,{data:r.rows[0]});return true;
  }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
 }
 if(pathname==="/api/v1/hr/profiles"&&request.method==="GET"){
  if(user?.role==="hr_manager")requireRoles(user,HR);else requireRoles(user,["staff_nurse"]);
  const params=[user.hospital_id];let scope="";
  if(user.role==="staff_nurse"){params.push(user.id);scope=" AND p.user_id=$2";}
  const r=await pool.query("SELECT p.id,p.user_id,p.employee_id,p.title,p.gender,p.date_of_birth,p.phone,p.designation,p.date_of_joining,p.qualification,p.nursing_registration_number,p.employment_status,p.previous_experience,p.previous_employer,p.submission_status,p.submitted_at,p.review_note,u.full_name,u.email,(SELECT count(*)::int FROM employee_documents d WHERE d.employee_profile_id=p.id) document_count,(SELECT count(*)::int FROM employee_documents d WHERE d.employee_profile_id=p.id AND d.verification_status='pending') pending_documents FROM employee_profiles p JOIN app_users u ON u.id=p.user_id AND u.hospital_id=p.hospital_id WHERE p.hospital_id=$1"+scope+" ORDER BY u.full_name",params);
  sendJson(response,200,{data:r.rows});return true;
 }
 if(pathname==="/api/v1/hr/profiles"&&request.method==="POST"){
  const isHr=user?.role==="hr_manager";if(isHr)requireRoles(user,HR);else requireRoles(user,["staff_nurse"]);
  const b=await readJson(request,32768);const userId=isHr?String(b.user_id??""):user.id;const employeeId=String(b.employee_id??"").trim();const gender=String(b.gender??"");const title=gender==="female"?"Staff Sister":gender==="male"?"Staff Brother":"";
  const phone=String(b.phone??"").trim();const designation=String(b.designation??"Staff Nurse").trim();const qualification=String(b.qualification??"").trim();const registration=String(b.nursing_registration_number??"").trim();const employer=String(b.previous_employer??"").trim();
  if(!UUID.test(userId)||(isHr&&!/^NUR-[A-Z0-9_-]{2,24}-\d{2}-\d{4,}$/.test(employeeId))||(!isHr&&employeeId&&!/^NUR-[A-Z0-9_-]{2,24}-\d{2}-\d{4,}$/.test(employeeId))||!["female","male"].includes(gender)||phone.length>20||designation.length<2||designation.length>100||qualification.length>160||registration.length>100||employer.length>160||(b.date_of_birth&&!validDate(b.date_of_birth))||(b.date_of_joining&&!validDate(b.date_of_joining))){sendJson(response,400,{error:"invalid_employee_profile"});return true;}
  const c=await pool.connect();
  try{
   await c.query("BEGIN");
   const target=await c.query("SELECT id FROM app_users WHERE id=$1 AND hospital_id=$2 AND role='staff_nurse' AND is_active=true",[userId,user.hospital_id]);
   if(!target.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"staff_nurse_not_found"});return true;}
   const existing=await c.query("SELECT id,employee_id,submission_status FROM employee_profiles WHERE user_id=$1 AND hospital_id=$2 FOR UPDATE",[userId,user.hospital_id]);
   let reservation=null;let assignedEmployeeId=employeeId;
   if(existing.rowCount){
    if(employeeId&&employeeId!==existing.rows[0].employee_id){await c.query("ROLLBACK");sendJson(response,409,{error:"employee_id_immutable"});return true;}
    if(!["draft","correction_required"].includes(existing.rows[0].submission_status)){
     await c.query("ROLLBACK");
     sendJson(response,409,{error:isHr?"profile_locked_after_submission":"profile_not_editable"});
     return true;
    }
    assignedEmployeeId=existing.rows[0].employee_id;
   }else if(isHr){
    const found=await c.query("SELECT id FROM employee_id_reservations WHERE hospital_id=$1 AND employee_id=$2 AND status='reserved' FOR UPDATE",[user.hospital_id,employeeId]);
    if(!found.rowCount){await c.query("ROLLBACK");sendJson(response,409,{error:"employee_id_not_reserved"});return true;}
    reservation=found.rows[0];
   }else{
    const found=await c.query("SELECT id,employee_id FROM employee_id_reservations WHERE hospital_id=$1 AND linked_user_id=$2 AND status='linked' FOR UPDATE",[user.hospital_id,user.id]);
    if(!found.rowCount){await c.query("ROLLBACK");sendJson(response,409,{error:"employee_id_not_assigned"});return true;}
    reservation=found.rows[0];assignedEmployeeId=reservation.employee_id;
   }
   const saved=await c.query("INSERT INTO employee_profiles(hospital_id,user_id,employee_id,title,gender,date_of_birth,phone,designation,date_of_joining,qualification,nursing_registration_number,previous_experience,previous_employer,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$14) ON CONFLICT(user_id) DO UPDATE SET title=EXCLUDED.title,gender=EXCLUDED.gender,date_of_birth=EXCLUDED.date_of_birth,phone=EXCLUDED.phone,designation=EXCLUDED.designation,date_of_joining=EXCLUDED.date_of_joining,qualification=EXCLUDED.qualification,nursing_registration_number=EXCLUDED.nursing_registration_number,previous_experience=EXCLUDED.previous_experience,previous_employer=EXCLUDED.previous_employer,submission_status=CASE WHEN employee_profiles.submission_status='correction_required' THEN 'draft' ELSE employee_profiles.submission_status END,review_note=CASE WHEN employee_profiles.submission_status='correction_required' THEN NULL ELSE employee_profiles.review_note END,reviewed_by=CASE WHEN employee_profiles.submission_status='correction_required' THEN NULL ELSE employee_profiles.reviewed_by END,reviewed_at=CASE WHEN employee_profiles.submission_status='correction_required' THEN NULL ELSE employee_profiles.reviewed_at END,updated_by=EXCLUDED.updated_by,updated_at=now() WHERE employee_profiles.hospital_id=EXCLUDED.hospital_id RETURNING id,user_id,employee_id,title,gender,employment_status,submission_status",[user.hospital_id,userId,assignedEmployeeId,title,gender,b.date_of_birth||null,phone||null,designation,b.date_of_joining||null,qualification||null,registration||null,b.previous_experience===true||b.previous_experience==="true",employer||null,user.id]);
   if(!saved.rowCount){await c.query("ROLLBACK");sendJson(response,409,{error:"profile_conflict"});return true;}
   if(reservation&&isHr)await c.query("UPDATE employee_id_reservations SET status='linked',linked_user_id=$1,linked_at=now() WHERE id=$2",[userId,reservation.id]);
   await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"hr.employee_profile_saved",entityType:"employee_profile",entityId:saved.rows[0].id,metadata:{employee_id:assignedEmployeeId,submitted_by_staff:!isHr}});
   await c.query("COMMIT");sendJson(response,201,{data:saved.rows[0]});return true;
  }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
 }
 if(pathname==="/api/v1/hr/profiles/submit"&&request.method==="POST"){
  requireRoles(user,["staff_nurse"]);const client=await pool.connect();try{await client.query("BEGIN");
   const profile=await client.query("SELECT id,previous_experience,submission_status FROM employee_profiles WHERE hospital_id=$1 AND user_id=$2 FOR UPDATE",[user.hospital_id,user.id]);
   if(!profile.rowCount){await client.query("ROLLBACK");sendJson(response,404,{error:"nursing_profile_not_found"});return true;}
   if(!["draft","correction_required"].includes(profile.rows[0].submission_status)){await client.query("ROLLBACK");sendJson(response,409,{error:"profile_already_submitted"});return true;}
   const docs=await client.query("SELECT DISTINCT ON(document_type) document_type,verification_status FROM employee_documents WHERE hospital_id=$1 AND employee_profile_id=$2 ORDER BY document_type,uploaded_at DESC,id DESC",[user.hospital_id,profile.rows[0].id]);
   const present=new Set(docs.rows.filter(x=>x.verification_status!=="rejected").map(x=>x.document_type));
   const required=["identity_proof","passport_photo","class_10_marksheet","class_12_marksheet","nursing_qualification_certificate","nursing_marksheet","nursing_registration_certificate"];
   if(profile.rows[0].previous_experience)required.push("experience_certificate","relieving_letter");
   const missing=required.filter(x=>!present.has(x));
   if(missing.length){await client.query("ROLLBACK");sendJson(response,400,{error:"required_documents_missing",missing});return true;}
   const saved=await client.query("UPDATE employee_profiles SET submission_status='submitted',submitted_at=now(),review_note=NULL,updated_at=now() WHERE id=$1 AND hospital_id=$2 RETURNING id,submission_status,submitted_at",[profile.rows[0].id,user.hospital_id]);
   await writeAudit(client,{hospitalId:user.hospital_id,actorId:user.id,action:"staff.nursing_profile_submitted",entityType:"employee_profile",entityId:profile.rows[0].id,metadata:{document_count:docs.rowCount}});
   await client.query("COMMIT");sendJson(response,200,{data:saved.rows[0]});return true;
  }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
 }
 const profileReviewMatch=pathname.match(/^\/api\/v1\/hr\/profiles\/([0-9a-f-]{36})\/review$/i);
 if(profileReviewMatch&&request.method==="POST"){
  requireRoles(user,HR);const b=await readJson(request);const status=String(b.status??"");const note=String(b.review_note??"").trim();
  if(!["approved","correction_required"].includes(status)||note.length>1000||(status==="correction_required"&&note.length<3)){sendJson(response,400,{error:"invalid_profile_review"});return true;}
  const c=await pool.connect();try{await c.query("BEGIN");
   if(status==="approved"){
    const profile=await c.query("SELECT previous_experience FROM employee_profiles WHERE id=$1 AND hospital_id=$2",[profileReviewMatch[1],user.hospital_id]);
    if(!profile.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"submitted_profile_not_found"});return true;}
    const docs=await c.query("SELECT DISTINCT ON(document_type) document_type,verification_status FROM employee_documents WHERE hospital_id=$1 AND employee_profile_id=$2 ORDER BY document_type,uploaded_at DESC,id DESC",[user.hospital_id,profileReviewMatch[1]]);
    const approved=new Set(docs.rows.filter(x=>x.verification_status==="approved").map(x=>x.document_type));
    const required=["identity_proof","passport_photo","class_10_marksheet","class_12_marksheet","nursing_qualification_certificate","nursing_marksheet","nursing_registration_certificate"];
    if(profile.rows[0].previous_experience)required.push("experience_certificate","relieving_letter");
    const pending=required.filter(x=>!approved.has(x));
    if(pending.length){await c.query("ROLLBACK");sendJson(response,409,{error:"required_documents_not_approved",pending});return true;}
   }
   const r=await c.query("UPDATE employee_profiles SET submission_status=$1,review_note=$2,reviewed_by=$3,reviewed_at=now(),updated_at=now() WHERE id=$4 AND hospital_id=$5 AND submission_status='submitted' RETURNING id,user_id,submission_status,review_note",[status,note||null,user.id,profileReviewMatch[1],user.hospital_id]);
   if(!r.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"submitted_profile_not_found"});return true;}
   await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"hr.nursing_profile_"+status,entityType:"employee_profile",entityId:profileReviewMatch[1]});
   await c.query("COMMIT");sendJson(response,200,{data:r.rows[0]});return true;
  }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
 }
 if(pathname==="/api/v1/hr/documents"&&request.method==="GET"){
  if(user?.role==="hr_manager")requireRoles(user,HR);else requireRoles(user,["staff_nurse"]);
  const params=[user.hospital_id];let scope="";
  if(user.role==="staff_nurse"){params.push(user.id);scope=" AND p.user_id=$2";}
  const r=await pool.query("SELECT d.id,d.employee_profile_id,p.employee_id,u.full_name,d.document_type,d.file_name,d.mime_type,d.byte_size,d.verification_status,d.review_note,d.uploaded_at,d.reviewed_at FROM employee_documents d JOIN employee_profiles p ON p.id=d.employee_profile_id AND p.hospital_id=d.hospital_id JOIN app_users u ON u.id=p.user_id AND u.hospital_id=p.hospital_id WHERE d.hospital_id=$1"+scope+" ORDER BY d.uploaded_at DESC LIMIT 500",params);
  sendJson(response,200,{data:r.rows});return true;
 }
 if(pathname==="/api/v1/hr/documents"&&request.method==="POST"){
  if(user?.role==="hr_manager")requireRoles(user,HR);else requireRoles(user,["staff_nurse"]);
  const b=await readJson(request,6*1024*1024);const profileId=String(b.employee_profile_id??"");const type=String(b.document_type??"");const mime=String(b.mime_type??"");const name=cleanFileName(b.file_name);const encoded=String(b.content_base64??"");
  if(!UUID.test(profileId)||!DOCUMENT_TYPES.has(type)||!MIME_TYPES.has(mime)||!name||encoded.length>Math.ceil(4*1024*1024*4/3)+8||!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)){sendJson(response,400,{error:"invalid_document"});return true;}
  const data=Buffer.from(encoded,"base64");
  if(!data.length||data.length>4*1024*1024||data.toString("base64")!==encoded||!hasMagic(data,mime)){sendJson(response,400,{error:"invalid_document_file"});return true;}
  const c=await pool.connect();try{await c.query("BEGIN");
   const profile=await c.query("SELECT id,user_id,submission_status FROM employee_profiles WHERE id=$1 AND hospital_id=$2",[profileId,user.hospital_id]);
   if(!profile.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"employee_profile_not_found"});return true;}
   if(user.role==="staff_nurse"&&profile.rows[0].user_id!==user.id){await c.query("ROLLBACK");sendJson(response,404,{error:"employee_profile_not_found"});return true;}
   if(user.role==="staff_nurse"&&!["draft","correction_required"].includes(profile.rows[0].submission_status)){await c.query("ROLLBACK");sendJson(response,409,{error:"profile_not_editable"});return true;}
   const saved=await c.query("INSERT INTO employee_documents(hospital_id,employee_profile_id,document_type,file_name,mime_type,byte_size,file_data,uploaded_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,employee_profile_id,document_type,file_name,mime_type,byte_size,verification_status,uploaded_at",[user.hospital_id,profileId,type,name,mime,data.length,data,user.id]);
   await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"hr.document_uploaded",entityType:"employee_document",entityId:saved.rows[0].id,metadata:{document_type:type,byte_size:data.length}});
   await c.query("COMMIT");sendJson(response,201,{data:saved.rows[0]});return true;
  }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
 }
 const fileMatch=pathname.match(/^\/api\/v1\/hr\/documents\/([0-9a-f-]{36})\/file$/i);
 if(fileMatch&&request.method==="GET"){
  if(user?.role==="hr_manager")requireRoles(user,HR);else requireRoles(user,["staff_nurse"]);
  const params=[fileMatch[1],user.hospital_id];let scope="";
  if(user.role==="staff_nurse"){params.push(user.id);scope=" AND p.user_id=$3";}
  const r=await pool.query("SELECT d.file_name,d.mime_type,d.file_data FROM employee_documents d JOIN employee_profiles p ON p.id=d.employee_profile_id AND p.hospital_id=d.hospital_id WHERE d.id=$1 AND d.hospital_id=$2"+scope,params);
  if(!r.rowCount){sendJson(response,404,{error:"document_not_found"});return true;}
  response.writeHead(200,{"content-type":r.rows[0].mime_type,"content-length":r.rows[0].file_data.length,"content-disposition":"attachment; filename*=UTF-8''"+encodeURIComponent(r.rows[0].file_name),"cache-control":"no-store","x-content-type-options":"nosniff","content-security-policy":"default-src 'none'; frame-ancestors 'none'"});response.end(r.rows[0].file_data);return true;
 }
 const reviewMatch=pathname.match(/^\/api\/v1\/hr\/documents\/([0-9a-f-]{36})\/review$/i);
 if(reviewMatch&&request.method==="POST"){
  requireRoles(user,HR);const b=await readJson(request);const status=String(b.status??"");const note=String(b.review_note??"").trim();
  if(!["approved","rejected"].includes(status)||note.length>1000||(status==="rejected"&&note.length<3)){sendJson(response,400,{error:"invalid_document_review"});return true;}
  const c=await pool.connect();try{await c.query("BEGIN");const r=await c.query("UPDATE employee_documents SET verification_status=$1,review_note=$2,reviewed_by=$3,reviewed_at=now() WHERE id=$4 AND hospital_id=$5 RETURNING id,verification_status,review_note,reviewed_at",[status,note||null,user.id,reviewMatch[1],user.hospital_id]);
   if(!r.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"document_not_found"});return true;}
   await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"hr.document_"+status,entityType:"employee_document",entityId:reviewMatch[1]});
   await c.query("COMMIT");sendJson(response,200,{data:r.rows[0]});return true;
  }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
 }
 if(pathname==="/api/v1/leave-requests"&&request.method==="GET"){
  requireRoles(user,["staff_nurse","ward_incharge",...LEAVE_REVIEWERS]);
  const own=["staff_nurse","ward_incharge"].includes(user.role);const params=[user.hospital_id];let scope="";
  if(own){params.push(user.id);scope=" AND l.user_id=$2";}
  const r=await pool.query("SELECT l.id,l.user_id,u.full_name,u.role,l.leave_type,l.start_date,l.end_date,l.reason,l.status,l.review_note,l.created_at,l.reviewed_at FROM leave_requests l JOIN app_users u ON u.id=l.user_id AND u.hospital_id=l.hospital_id WHERE l.hospital_id=$1"+scope+" ORDER BY l.created_at DESC LIMIT 300",params);
  sendJson(response,200,{data:r.rows});return true;
 }
 if(pathname==="/api/v1/leave-requests"&&request.method==="POST"){
  requireRoles(user,["staff_nurse","ward_incharge"]);const b=await readJson(request);const type=String(b.leave_type??"");const start=String(b.start_date??"");const end=String(b.end_date??"");const reason=String(b.reason??"").trim();
  if(!["casual","sick","earned","other"].includes(type)||!validDate(start)||!validDate(end)||end<start||reason.length<3||reason.length>1000){sendJson(response,400,{error:"invalid_leave_request"});return true;}
  const client=await pool.connect();try{await client.query("BEGIN");
   const r=await client.query("INSERT INTO leave_requests(hospital_id,user_id,leave_type,start_date,end_date,reason) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,leave_type,start_date,end_date,reason,status,created_at",[user.hospital_id,user.id,type,start,end,reason]);
   await writeAudit(client,{hospitalId:user.hospital_id,actorId:user.id,action:"leave.requested",entityType:"leave_request",entityId:r.rows[0].id,metadata:{leave_type:type}});
   await client.query("COMMIT");sendJson(response,201,{data:r.rows[0]});return true;
  }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
 }
 const leaveMatch=pathname.match(/^\/api\/v1\/leave-requests\/([0-9a-f-]{36})\/review$/i);
 if(leaveMatch&&request.method==="POST"){
  requireRoles(user,LEAVE_REVIEWERS);const b=await readJson(request);const status=String(b.status??"");const note=String(b.review_note??"").trim();
  if(!["approved","rejected"].includes(status)||note.length>1000||(status==="rejected"&&note.length<3)){sendJson(response,400,{error:"invalid_leave_review"});return true;}
  const c=await pool.connect();try{await c.query("BEGIN");const r=await c.query("UPDATE leave_requests SET status=$1,review_note=$2,reviewed_by=$3,reviewed_at=now() WHERE id=$4 AND hospital_id=$5 AND status='pending' RETURNING id,status,review_note",[status,note||null,user.id,leaveMatch[1],user.hospital_id]);
   if(!r.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"pending_leave_request_not_found"});return true;}
   await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"leave."+status,entityType:"leave_request",entityId:leaveMatch[1]});
   await c.query("COMMIT");sendJson(response,200,{data:r.rows[0]});return true;
  }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
 }
 if(pathname==="/api/v1/hr/reports/summary"&&request.method==="GET"){
  requireRoles(user,["hr_manager","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent"]);
  const [staff,docs,leave,attendance]=await Promise.all([
   pool.query("SELECT count(*)::int total_staff,count(*) FILTER(WHERE employment_status='active')::int active_staff,count(*) FILTER(WHERE employment_status='on_leave')::int on_leave FROM employee_profiles WHERE hospital_id=$1",[user.hospital_id]),
   pool.query("SELECT verification_status,count(*)::int total FROM employee_documents WHERE hospital_id=$1 GROUP BY verification_status",[user.hospital_id]),
   pool.query("SELECT status,count(*)::int total FROM leave_requests WHERE hospital_id=$1 GROUP BY status",[user.hospital_id]),
   pool.query("SELECT count(*)::int records,count(*) FILTER(WHERE status IN ('present','late'))::int present,count(*) FILTER(WHERE status='absent')::int absent FROM attendance_records WHERE hospital_id=$1 AND duty_date=(now() AT TIME ZONE 'Asia/Kolkata')::date",[user.hospital_id])
  ]);
  sendJson(response,200,{data:{staff:staff.rows[0],documents:Object.fromEntries(docs.rows.map(x=>[x.verification_status,x.total])),leave:Object.fromEntries(leave.rows.map(x=>[x.status,x.total])),attendance:attendance.rows[0]}});return true;
 }
 return false;
}
