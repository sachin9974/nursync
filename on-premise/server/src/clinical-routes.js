import { writeAudit } from "./audit.js";
import { requireRoles } from "./authorization.js";
import { readJson, sendJson } from "./http.js";

const STAFF = ["nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge","staff_nurse"];
const MANAGERS = ["hospital_admin","hr_manager","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent"];
const ASSIGNERS = ["hospital_admin","nursing_superintendent","deputy_superintendent"];
const STRUCTURE_READERS = [...STAFF,"hospital_admin","hr_manager"];
const PATIENT_READERS = [...STAFF,"hospital_admin"];
function validDateKey(value){if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const d=new Date(value+"T00:00:00Z");return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;}

export async function handleClinicalRoute({request,response,user,pool,pathname}) {
  if(pathname==="/api/v1/invitations"&&request.method==="POST"){
    const roleMap={
      hospital_admin:["hr_manager","nursing_superintendent"],
      hr_manager:["staff_nurse"],
      nursing_superintendent:["deputy_superintendent","assistant_nursing_superintendent","ward_incharge"]
    };
    requireRoles(user,Object.keys(roleMap));
    const b=await readJson(request);const email=String(b.email??"").trim().toLowerCase();const name=String(b.full_name??"").trim();const role=String(b.role??"");
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||name.length<2||name.length>160||!roleMap[user.role].includes(role)){sendJson(response,400,{error:"invalid_invitation"});return true;}
    const {newInvitationToken,hashToken}=await import("./security.js");const token=newInvitationToken();const c=await pool.connect();
    try{await c.query("BEGIN");
      const ins=await c.query("INSERT INTO local_invitations(hospital_id,email,full_name,role,token_hash,created_by,expires_at) VALUES($1,$2,$3,$4,$5,$6,now()+interval '24 hours') RETURNING id,email,full_name,role,expires_at",[user.hospital_id,email,name,role,hashToken(token),user.id]);
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"invitation.created",entityType:"invitation",entityId:ins.rows[0].id,metadata:{role}});
      await c.query("COMMIT");sendJson(response,201,{data:ins.rows[0],invite_token:token,delivery:"copy_and_share_securely_within_hospital"});
    }catch(e){await c.query("ROLLBACK");if(e.code==="23505"){sendJson(response,409,{error:"pending_invitation_exists"});return true;}throw e;}finally{c.release();}return true;
  }
  if(pathname==="/api/v1/invitations"&&request.method==="GET"){
    requireRoles(user,["hospital_admin","hr_manager","nursing_superintendent"]);
    const r=await pool.query("SELECT id,email,full_name,role,expires_at,accepted_at,revoked_at FROM local_invitations WHERE hospital_id=$1 AND ($2='hospital_admin' OR created_by=$3) ORDER BY created_at DESC LIMIT 200",[user.hospital_id,user.role,user.id]);
    sendJson(response,200,{data:r.rows});return true;
  }
  if(pathname==="/api/v1/invitations/revoke"&&request.method==="POST"){
    requireRoles(user,["hospital_admin","hr_manager","nursing_superintendent"]);
    const b=await readJson(request);const id=String(b.invitation_id??"");
    if(!/^[0-9a-f-]{36}$/i.test(id)){sendJson(response,400,{error:"invalid_invitation_id"});return true;}
    const c=await pool.connect();try{await c.query("BEGIN");
      const r=await c.query("UPDATE local_invitations SET revoked_at=now() WHERE id=$1 AND hospital_id=$2 AND accepted_at IS NULL AND revoked_at IS NULL AND ($3='hospital_admin' OR created_by=$4) RETURNING id",[id,user.hospital_id,user.role,user.id]);
      if(!r.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"invitation_not_found"});return true;}
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"invitation.revoked",entityType:"invitation",entityId:id});
      await c.query("COMMIT");sendJson(response,200,{revoked:true});
    }catch(error){await c.query("ROLLBACK");throw error;}finally{c.release();}return true;
  }
  if(pathname==="/api/v1/departments"&&request.method==="POST"){
    requireRoles(user,["hospital_admin"]);const b=await readJson(request);const name=String(b.name??"").trim();
    if(name.length<2||name.length>100){sendJson(response,400,{error:"invalid_department_name"});return true;}
    const c=await pool.connect();try{await c.query("BEGIN");
      const r=await c.query("INSERT INTO departments(hospital_id,name) VALUES($1,$2) RETURNING id,name",[user.hospital_id,name]);
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"department.created",entityType:"department",entityId:r.rows[0].id});
      await c.query("COMMIT");sendJson(response,201,{data:r.rows[0]});
    }catch(error){await c.query("ROLLBACK");throw error;}finally{c.release();}return true;
  }
  if(pathname==="/api/v1/wards"&&request.method==="POST"){
    requireRoles(user,["hospital_admin"]);const b=await readJson(request);const department=String(b.department_id??"");const name=String(b.name??"").trim();const floor=String(b.floor??"").trim();const room=String(b.room??"").trim();
    if(!/^[0-9a-f-]{36}$/i.test(department)||name.length<1||name.length>100||floor.length>60||room.length>60){sendJson(response,400,{error:"invalid_ward"});return true;}
    const c=await pool.connect();try{await c.query("BEGIN");
      const r=await c.query("INSERT INTO wards(hospital_id,department_id,name,floor,room) SELECT $1,id,$3,$4,$5 FROM departments WHERE id=$2 AND hospital_id=$1 AND is_active=true RETURNING id,name,floor,room,department_id",[user.hospital_id,department,name,floor||null,room||null]);
      if(!r.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"department_not_found"});return true;}
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"ward.created",entityType:"ward",entityId:r.rows[0].id});
      await c.query("COMMIT");sendJson(response,201,{data:r.rows[0]});
    }catch(error){await c.query("ROLLBACK");throw error;}finally{c.release();}return true;
  }
  if(pathname==="/api/v1/beds"&&request.method==="POST"){
    requireRoles(user,["hospital_admin"]);const b=await readJson(request);const ward=String(b.ward_id??"");const code=String(b.bed_code??"").trim();
    if(!/^[0-9a-f-]{36}$/i.test(ward)||code.length<1||code.length>32){sendJson(response,400,{error:"invalid_bed"});return true;}
    const c=await pool.connect();try{await c.query("BEGIN");
      const r=await c.query("INSERT INTO beds(hospital_id,ward_id,bed_code) SELECT $1,id,$3 FROM wards WHERE id=$2 AND hospital_id=$1 AND is_active=true RETURNING id,ward_id,bed_code",[user.hospital_id,ward,code]);
      if(!r.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"ward_not_found"});return true;}
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"bed.created",entityType:"bed",entityId:r.rows[0].id});
      await c.query("COMMIT");sendJson(response,201,{data:r.rows[0]});
    }catch(error){await c.query("ROLLBACK");throw error;}finally{c.release();}return true;
  }
  if(pathname==="/api/v1/audit-events"&&request.method==="GET"){
    requireRoles(user,["hospital_admin"]);const r=await pool.query("SELECT id,actor_user_id,action,entity_type,entity_id,metadata,created_at FROM audit_events WHERE hospital_id=$1 ORDER BY created_at DESC LIMIT 500",[user.hospital_id]);
    sendJson(response,200,{data:r.rows});return true;
  }

  if (pathname === "/api/v1/super-admin/summary" && request.method === "GET") {
    requireRoles(user, ["super_admin"]);
    const r = await pool.query(
      "SELECT (SELECT count(*)::int FROM patients WHERE hospital_id=$1 AND admission_status='admitted') patient_total, " +
      "(SELECT count(*)::int FROM departments WHERE hospital_id=$1 AND is_active=true) department_total, " +
      "(SELECT count(*)::int FROM app_users WHERE hospital_id=$1 AND role IN ('nursing_superintendent','deputy_superintendent','assistant_nursing_superintendent','ward_incharge','staff_nurse')) nursing_staff_total, " +
      "(SELECT count(*)::int FROM attendance_records WHERE hospital_id=$1 AND duty_date=(now() AT TIME ZONE 'Asia/Kolkata')::date AND status IN ('present','late')) present_today, " +
      "(SELECT count(*)::int FROM attendance_records WHERE hospital_id=$1 AND duty_date=(now() AT TIME ZONE 'Asia/Kolkata')::date AND check_in_at IS NOT NULL AND check_out_at IS NULL) currently_working, " +
      "(SELECT count(*)::int FROM attendance_records WHERE hospital_id=$1 AND check_out_at IS NOT NULL) completed_shifts",
      [user.hospital_id]
    );
    const byDepartment=await pool.query("SELECT d.id,d.name department_name,count(DISTINCT p.id)::int patient_total FROM departments d LEFT JOIN wards w ON w.department_id=d.id AND w.hospital_id=d.hospital_id AND w.is_active=true LEFT JOIN patient_ward_assignments a ON a.ward_id=w.id AND a.hospital_id=w.hospital_id AND a.ended_at IS NULL LEFT JOIN patients p ON p.id=a.patient_id AND p.hospital_id=a.hospital_id AND p.admission_status='admitted' WHERE d.hospital_id=$1 AND d.is_active=true GROUP BY d.id,d.name ORDER BY d.name",[user.hospital_id]);
    sendJson(response,200,{data:{...r.rows[0],department_patient_counts:byDepartment.rows}}); return true;
  }
  if (pathname === "/api/v1/departments" && request.method === "GET") {
    requireRoles(user,STRUCTURE_READERS);
    const r=await pool.query("SELECT id,name FROM departments WHERE hospital_id=$1 AND is_active=true ORDER BY name",[user.hospital_id]);
    sendJson(response,200,{data:r.rows}); return true;
  }
  if (pathname === "/api/v1/wards" && request.method === "GET") {
    requireRoles(user,STRUCTURE_READERS);const params=[user.hospital_id];let scope="";
    if(["staff_nurse","ward_incharge"].includes(user.role)){params.push(user.id);scope="AND EXISTS(SELECT 1 FROM staff_ward_assignments own WHERE own.hospital_id=w.hospital_id AND own.user_id=$2 AND own.ward_id=w.id AND own.ended_at IS NULL)";}
    const r=await pool.query("SELECT w.id,w.name,w.floor,w.room,d.name department_name FROM wards w JOIN departments d ON d.id=w.department_id AND d.hospital_id=w.hospital_id WHERE w.hospital_id=$1 AND w.is_active=true "+scope+" ORDER BY d.name,w.name",params);
    sendJson(response,200,{data:r.rows}); return true;
  }
  if(pathname==="/api/v1/staff"&&request.method==="GET"){
    requireRoles(user,["hospital_admin","hr_manager","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge"]);const params=[user.hospital_id];let scope="";
    let roleScope="u.role IN ('staff_nurse','ward_incharge')";
    if(user.role==="hospital_admin")roleScope="u.role<>'super_admin'";
    else if(user.role==="hr_manager"||user.role==="ward_incharge")roleScope="u.role='staff_nurse'";
    else if(user.role==="nursing_superintendent")roleScope="u.role IN ('deputy_superintendent','assistant_nursing_superintendent','ward_incharge','staff_nurse')";
    const wardFilter=new URL(request.url??"/","http://localhost").searchParams.get("ward_id");
    if(wardFilter){if(!/^[0-9a-f-]{36}$/i.test(wardFilter)){sendJson(response,400,{error:"invalid_ward_id"});return true;}params.push(wardFilter);scope+=" AND swa.ward_id=$"+params.length;}
    if(user.role==="ward_incharge"){params.push(user.id);scope+=" AND EXISTS(SELECT 1 FROM staff_ward_assignments own WHERE own.hospital_id=u.hospital_id AND own.user_id=$"+params.length+" AND own.ward_id=swa.ward_id AND own.ended_at IS NULL) AND u.role='staff_nurse'";}
    const r=await pool.query("SELECT u.id,u.email,u.full_name,u.role,swa.ward_id,w.name ward_name FROM app_users u LEFT JOIN staff_ward_assignments swa ON swa.user_id=u.id AND swa.hospital_id=u.hospital_id AND swa.ended_at IS NULL LEFT JOIN wards w ON w.id=swa.ward_id AND w.hospital_id=swa.hospital_id WHERE u.hospital_id=$1 AND u.is_active=true AND "+roleScope+" "+scope+" ORDER BY u.full_name",params);
    sendJson(response,200,{data:r.rows});return true;
  }
  if(pathname==="/api/v1/ward-assignments"&&request.method==="GET"){
    requireRoles(user,[...MANAGERS,"ward_incharge","staff_nurse"]);const params=[user.hospital_id];let scope="";
    if(user.role==="staff_nurse"){params.push(user.id);scope="AND a.user_id=$2";}
    else if(user.role==="hr_manager"){scope="AND u.role='staff_nurse'";}
    else if(user.role==="ward_incharge"){params.push(user.id);scope="AND u.role='staff_nurse' AND EXISTS(SELECT 1 FROM staff_ward_assignments own WHERE own.hospital_id=a.hospital_id AND own.user_id=$2 AND own.ward_id=a.ward_id AND own.ended_at IS NULL)";}
    const r=await pool.query("SELECT a.id,a.user_id,u.full_name,u.email,u.role,a.ward_id,w.name ward_name,a.assigned_at FROM staff_ward_assignments a JOIN app_users u ON u.id=a.user_id AND u.hospital_id=a.hospital_id JOIN wards w ON w.id=a.ward_id AND w.hospital_id=a.hospital_id WHERE a.hospital_id=$1 AND a.ended_at IS NULL "+scope+" ORDER BY w.name,u.full_name",params);
    sendJson(response,200,{data:r.rows});return true;
  }
  if(pathname==="/api/v1/beds"&&request.method==="GET"){
    requireRoles(user,STRUCTURE_READERS);const params=[user.hospital_id];let scope="";
    const wardFilter=new URL(request.url??"/","http://localhost").searchParams.get("ward_id");
    if(wardFilter){if(!/^[0-9a-f-]{36}$/i.test(wardFilter)){sendJson(response,400,{error:"invalid_ward_id"});return true;}params.push(wardFilter);scope="AND b.ward_id=$2";}
    if(["staff_nurse","ward_incharge"].includes(user.role)){params.push(user.id);scope+=" AND EXISTS(SELECT 1 FROM staff_ward_assignments own WHERE own.hospital_id=b.hospital_id AND own.user_id=$"+params.length+" AND own.ward_id=b.ward_id AND own.ended_at IS NULL)";}
    const r=await pool.query("SELECT b.id,b.ward_id,w.name ward_name,b.bed_code,EXISTS(SELECT 1 FROM patient_ward_assignments a WHERE a.hospital_id=b.hospital_id AND a.bed_id=b.id AND a.ended_at IS NULL) occupied FROM beds b JOIN wards w ON w.id=b.ward_id AND w.hospital_id=b.hospital_id WHERE b.hospital_id=$1 AND b.is_active=true "+scope+" ORDER BY w.name,b.bed_code",params);
    sendJson(response,200,{data:r.rows});return true;
  }
  if (pathname === "/api/v1/patients" && request.method === "GET") {
    requireRoles(user,PATIENT_READERS);
    const params=[user.hospital_id]; let scope="";
    if(user.role==="staff_nurse"){params.push(user.id);scope="AND EXISTS(SELECT 1 FROM patient_ward_assignments a WHERE a.patient_id=p.id AND a.hospital_id=p.hospital_id AND a.ended_at IS NULL AND a.assigned_staff_user_id=$2)";}
    else if(user.role==="ward_incharge"){params.push(user.id);scope="AND EXISTS(SELECT 1 FROM patient_ward_assignments a JOIN staff_ward_assignments s ON s.ward_id=a.ward_id AND s.hospital_id=a.hospital_id WHERE a.patient_id=p.id AND a.hospital_id=p.hospital_id AND a.ended_at IS NULL AND s.user_id=$2 AND s.ended_at IS NULL)";}
    const search=new URL(request.url??"/","http://localhost").searchParams.get("q")?.trim()??"";
    if(search.length>100){sendJson(response,400,{error:"search_too_long"});return true;}
    if(search){params.push("%"+search.replace(/[\\%_]/g,ch=>"\\"+ch)+"%");const index=params.length;scope+=" AND (p.local_patient_number ILIKE $"+index+" OR p.display_name ILIKE $"+index+" OR COALESCE(w.name,'') ILIKE $"+index+" OR COALESCE(b.bed_code,'') ILIKE $"+index+")";}
    const r=await pool.query("SELECT p.id,p.local_patient_number,p.display_name,p.admission_status,p.admitted_at,w.name ward_name,b.bed_code FROM patients p LEFT JOIN patient_ward_assignments a ON a.patient_id=p.id AND a.hospital_id=p.hospital_id AND a.ended_at IS NULL LEFT JOIN wards w ON w.id=a.ward_id AND w.hospital_id=a.hospital_id LEFT JOIN beds b ON b.id=a.bed_id AND b.hospital_id=a.hospital_id WHERE p.hospital_id=$1 AND p.admission_status='admitted' "+scope+" ORDER BY p.admitted_at DESC LIMIT 500",params);
    sendJson(response,200,{data:r.rows}); return true;
  }
  if(pathname==="/api/v1/patient-assignments"&&request.method==="GET"){
    requireRoles(user,PATIENT_READERS);const params=[user.hospital_id];let scope="";
    if(user.role==="staff_nurse"){params.push(user.id);scope="AND a.assigned_staff_user_id=$2";}
    else if(user.role==="ward_incharge"){params.push(user.id);scope="AND EXISTS(SELECT 1 FROM staff_ward_assignments own WHERE own.hospital_id=a.hospital_id AND own.user_id=$2 AND own.ward_id=a.ward_id AND own.ended_at IS NULL)";}
    const r=await pool.query("SELECT a.id,a.patient_id,p.local_patient_number,p.display_name,a.ward_id,w.name ward_name,a.bed_id,b.bed_code,a.assigned_staff_user_id,s.full_name assigned_staff_name,a.assigned_at FROM patient_ward_assignments a JOIN patients p ON p.id=a.patient_id AND p.hospital_id=a.hospital_id JOIN wards w ON w.id=a.ward_id AND w.hospital_id=a.hospital_id LEFT JOIN beds b ON b.id=a.bed_id AND b.hospital_id=a.hospital_id LEFT JOIN app_users s ON s.id=a.assigned_staff_user_id AND s.hospital_id=a.hospital_id WHERE a.hospital_id=$1 AND a.ended_at IS NULL AND p.admission_status='admitted' "+scope+" ORDER BY w.name,p.local_patient_number",params);
    sendJson(response,200,{data:r.rows});return true;
  }
  if (pathname === "/api/v1/patients" && request.method === "POST") {
    requireRoles(user,["hospital_admin"]);
    const b=await readJson(request); const no=String(b.local_patient_number??"").trim(); const name=String(b.display_name??"").trim();
    if(!/^[A-Za-z0-9-]{2,32}$/.test(no)||name.length<2||name.length>160){sendJson(response,400,{error:"invalid_patient_details"});return true;}
    const c=await pool.connect();
    try{
      await c.query("BEGIN");
      const r=await c.query("INSERT INTO patients(hospital_id,local_patient_number,display_name,created_by) VALUES($1,$2,$3,$4) RETURNING id,local_patient_number,display_name,admission_status,admitted_at",[user.hospital_id,no,name,user.id]);
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"patient.admitted",entityType:"patient",entityId:r.rows[0].id});
      await c.query("COMMIT");sendJson(response,201,{data:r.rows[0]});
    }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();} return true;
  }
  if (pathname === "/api/v1/ward-assignments" && request.method === "POST") {
    requireRoles(user,ASSIGNERS);
    const b=await readJson(request); const target=String(b.user_id??""); const ward=String(b.ward_id??"");
    if(!/^[0-9a-f-]{36}$/i.test(target)||!/^[0-9a-f-]{36}$/i.test(ward)){sendJson(response,400,{error:"invalid_assignment"});return true;}
    const c=await pool.connect();
    try{
      await c.query("BEGIN");
      const person=await c.query("SELECT role FROM app_users WHERE id=$1 AND hospital_id=$2 AND is_active=true",[target,user.hospital_id]);
      if(!person.rowCount||!["staff_nurse","ward_incharge"].includes(person.rows[0].role)){await c.query("ROLLBACK");sendJson(response,400,{error:"target_user_not_assignable"});return true;}
      if(person.rows[0].role==="ward_incharge"&&user.role!=="nursing_superintendent"){await c.query("ROLLBACK");sendJson(response,403,{error:"only_nursing_superintendent_assigns_ward_incharge"});return true;}
      const w=await c.query("SELECT id FROM wards WHERE id=$1 AND hospital_id=$2 AND is_active=true",[ward,user.hospital_id]);
      if(!w.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"ward_not_found"});return true;}
      await c.query("UPDATE staff_ward_assignments SET ended_at=now() WHERE hospital_id=$1 AND user_id=$2 AND ended_at IS NULL",[user.hospital_id,target]);
      const ins=await c.query("INSERT INTO staff_ward_assignments(hospital_id,user_id,ward_id,assigned_by) VALUES($1,$2,$3,$4) RETURNING id,user_id,ward_id,assigned_at",[user.hospital_id,target,ward,user.id]);
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"staff.ward_assigned",entityType:"staff_ward_assignment",entityId:ins.rows[0].id});
      await c.query("COMMIT");sendJson(response,201,{data:ins.rows[0]});
    }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();} return true;
  }
  if (pathname === "/api/v1/patient-assignments" && request.method === "POST") {
    requireRoles(user,ASSIGNERS);
    const b=await readJson(request); const patient=String(b.patient_id??""); const ward=String(b.ward_id??""); const staff=b.assigned_staff_user_id?String(b.assigned_staff_user_id):null; const bed=b.bed_id?String(b.bed_id):null;
    if(!/^[0-9a-f-]{36}$/i.test(patient)||!/^[0-9a-f-]{36}$/i.test(ward)||(staff&&!/^[0-9a-f-]{36}$/i.test(staff))||(bed&&!/^[0-9a-f-]{36}$/i.test(bed))){sendJson(response,400,{error:"invalid_patient_assignment"});return true;}
    const c=await pool.connect();
    try{
      await c.query("BEGIN");
      const p=await c.query("SELECT id FROM patients WHERE id=$1 AND hospital_id=$2 AND admission_status='admitted' FOR UPDATE",[patient,user.hospital_id]);
      if(!p.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"patient_not_found"});return true;}
      const w=await c.query("SELECT id FROM wards WHERE id=$1 AND hospital_id=$2 AND is_active=true",[ward,user.hospital_id]);
      if(!w.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"ward_not_found"});return true;}
      if(bed){
        const valid=await c.query("SELECT id FROM beds WHERE id=$1 AND ward_id=$2 AND hospital_id=$3 AND is_active=true FOR UPDATE",[bed,ward,user.hospital_id]);
        if(!valid.rowCount){await c.query("ROLLBACK");sendJson(response,400,{error:"bed_not_in_selected_ward"});return true;}
        const occupied=await c.query("SELECT id FROM patient_ward_assignments WHERE hospital_id=$1 AND bed_id=$2 AND ended_at IS NULL AND patient_id<>$3 LIMIT 1",[user.hospital_id,bed,patient]);
        if(occupied.rowCount){await c.query("ROLLBACK");sendJson(response,409,{error:"bed_occupied"});return true;}
      }
      if(staff){const valid=await c.query("SELECT u.id FROM app_users u JOIN staff_ward_assignments swa ON swa.user_id=u.id AND swa.hospital_id=u.hospital_id WHERE u.id=$1 AND u.hospital_id=$2 AND u.role='staff_nurse' AND u.is_active=true AND swa.ward_id=$3 AND swa.ended_at IS NULL",[staff,user.hospital_id,ward]);if(!valid.rowCount){await c.query("ROLLBACK");sendJson(response,400,{error:"assigned_staff_not_valid_for_ward"});return true;}}
      await c.query("UPDATE patient_ward_assignments SET ended_at=now() WHERE patient_id=$1 AND hospital_id=$2 AND ended_at IS NULL",[patient,user.hospital_id]);
      const ins=await c.query("INSERT INTO patient_ward_assignments(hospital_id,patient_id,ward_id,bed_id,assigned_by,assigned_staff_user_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,patient_id,ward_id,bed_id,assigned_staff_user_id,assigned_at",[user.hospital_id,patient,ward,bed,user.id,staff]);
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"patient.ward_assigned",entityType:"patient_ward_assignment",entityId:ins.rows[0].id});
      await c.query("COMMIT");sendJson(response,201,{data:ins.rows[0]});
    }catch(e){await c.query("ROLLBACK");if(e.code==="23505"&&e.constraint==="bed_one_current_patient"){sendJson(response,409,{error:"bed_occupied"});return true;}throw e;}finally{c.release();} return true;
  }
  const discharge=pathname.match(/^\/api\/v1\/patients\/([0-9a-f-]{36})\/discharge$/i);
  if(discharge&&request.method==="POST"){
    requireRoles(user,["hospital_admin"]);const c=await pool.connect();
    try{
      await c.query("BEGIN");
      const p=await c.query("UPDATE patients SET admission_status='discharged',discharged_at=now(),updated_at=now() WHERE id=$1 AND hospital_id=$2 AND admission_status='admitted' RETURNING id",[discharge[1],user.hospital_id]);
      if(!p.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"patient_not_found_or_not_admitted"});return true;}
      await c.query("UPDATE patient_ward_assignments SET ended_at=now() WHERE patient_id=$1 AND hospital_id=$2 AND ended_at IS NULL",[discharge[1],user.hospital_id]);
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"patient.discharged",entityType:"patient",entityId:discharge[1]});
      await c.query("COMMIT");sendJson(response,200,{discharged:true});
    }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();} return true;
  }
  if(pathname==="/api/v1/rosters"&&request.method==="GET"){
    requireRoles(user,[...MANAGERS,"ward_incharge","staff_nurse"]);const params=[user.hospital_id];let scope="";
    if(user.role==="staff_nurse"){params.push(user.id);scope="AND r.user_id=$"+params.length;}else if(user.role==="ward_incharge"){params.push(user.id);scope="AND u.role='staff_nurse' AND EXISTS(SELECT 1 FROM staff_ward_assignments own WHERE own.hospital_id=r.hospital_id AND own.user_id=$"+params.length+" AND own.ward_id=r.ward_id AND own.ended_at IS NULL)";}
    const searchParams=new URL(request.url??"/","http://localhost").searchParams;
    const fromDate=searchParams.get("from"),toDate=searchParams.get("to");let dateFilter="";
    if(fromDate||toDate){
      if(!validDateKey(fromDate)||!validDateKey(toDate)||fromDate>toDate||(Date.parse(toDate+"T00:00:00Z")-Date.parse(fromDate+"T00:00:00Z"))/86400000>62){sendJson(response,400,{error:"invalid_duty_date_range"});return true;}
      params.push(fromDate,toDate);dateFilter="r.duty_date BETWEEN $"+(params.length-1)+" AND $"+params.length;
    }else{
      const queryDate=searchParams.get("date");const date=queryDate??new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
      if(!validDateKey(date)){sendJson(response,400,{error:"invalid_duty_date"});return true;}
      params.push(date);dateFilter="r.duty_date=$"+params.length;
    }
    const r=await pool.query("SELECT r.id,r.user_id,u.full_name,u.role,r.ward_id,w.name ward_name,r.duty_date,r.shift_code,r.assigned_by,r.created_at,a.check_in_at,a.check_out_at,a.status attendance_status FROM duty_rosters r JOIN app_users u ON u.id=r.user_id AND u.hospital_id=r.hospital_id JOIN wards w ON w.id=r.ward_id AND w.hospital_id=r.hospital_id LEFT JOIN attendance_records a ON a.hospital_id=r.hospital_id AND a.user_id=r.user_id AND a.duty_date=r.duty_date WHERE r.hospital_id=$1 "+scope+" AND "+dateFilter+" ORDER BY r.duty_date DESC,w.name,u.full_name",params);
    sendJson(response,200,{data:r.rows});return true;
  }
  if(pathname==="/api/v1/rosters"&&request.method==="POST"){
    requireRoles(user,["nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge"]);const b=await readJson(request);const target=String(b.user_id??"");const ward=String(b.ward_id??"");const date=String(b.duty_date??"");const shift=String(b.shift_code??"");
    if(!/^[0-9a-f-]{36}$/i.test(target)||!/^[0-9a-f-]{36}$/i.test(ward)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date+"T00:00:00Z").toISOString().slice(0,10)!==date||!["M","G","E","N","OFF"].includes(shift)){sendJson(response,400,{error:"invalid_roster"});return true;}
    const c=await pool.connect();try{await c.query("BEGIN");
      const person=await c.query("SELECT role FROM app_users WHERE id=$1 AND hospital_id=$2 AND is_active=true",[target,user.hospital_id]);
      if(!person.rowCount||!["staff_nurse","ward_incharge"].includes(person.rows[0].role)){await c.query("ROLLBACK");sendJson(response,404,{error:"staff_not_found"});return true;}
      if(user.role==="ward_incharge"&&person.rows[0].role!=="staff_nurse"){await c.query("ROLLBACK");sendJson(response,403,{error:"forbidden"});return true;}
      const targetAssignment=await c.query("SELECT id FROM staff_ward_assignments WHERE hospital_id=$1 AND user_id=$2 AND ward_id=$3 AND ended_at IS NULL",[user.hospital_id,target,ward]);
      if(!targetAssignment.rowCount){await c.query("ROLLBACK");sendJson(response,409,{error:"staff_not_assigned_to_ward"});return true;}
      if(user.role==="ward_incharge"){const own=await c.query("SELECT id FROM staff_ward_assignments WHERE hospital_id=$1 AND user_id=$2 AND ward_id=$3 AND ended_at IS NULL",[user.hospital_id,user.id,ward]);if(!own.rowCount){await c.query("ROLLBACK");sendJson(response,403,{error:"ward_not_assigned"});return true;}}
      const attendance=await c.query("SELECT id FROM attendance_records WHERE hospital_id=$1 AND user_id=$2 AND duty_date=$3 AND check_in_at IS NOT NULL",[user.hospital_id,target,date]);
      if(attendance.rowCount){await c.query("ROLLBACK");sendJson(response,409,{error:"attendance_already_started"});return true;}
      const r=await c.query("INSERT INTO duty_rosters(hospital_id,user_id,ward_id,duty_date,shift_code,assigned_by) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(user_id,duty_date) DO UPDATE SET ward_id=EXCLUDED.ward_id,shift_code=EXCLUDED.shift_code,assigned_by=EXCLUDED.assigned_by,updated_at=now() WHERE duty_rosters.hospital_id=EXCLUDED.hospital_id RETURNING id,user_id,ward_id,duty_date,shift_code",[user.hospital_id,target,ward,date,shift,user.id]);
      if(!r.rowCount){await c.query("ROLLBACK");sendJson(response,409,{error:"roster_conflict"});return true;}
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"roster.assigned",entityType:"duty_roster",entityId:r.rows[0].id,metadata:{shift_code:shift,duty_date:date}});
      await c.query("COMMIT");sendJson(response,200,{data:r.rows[0]});
    }catch(error){await c.query("ROLLBACK");throw error;}finally{c.release();}return true;
  }
  if(pathname==="/api/v1/attendance/check-in"&&request.method==="POST"){
    requireRoles(user,["staff_nurse","ward_incharge"]);const c=await pool.connect();
    try{
      await c.query("BEGIN");
      const open=await c.query("SELECT id FROM attendance_records WHERE hospital_id=$1 AND user_id=$2 AND check_in_at IS NOT NULL AND check_out_at IS NULL ORDER BY check_in_at DESC LIMIT 1 FOR UPDATE",[user.hospital_id,user.id]);
      if(open.rowCount){await c.query("ROLLBACK");sendJson(response,409,{error:"attendance_already_open"});return true;}
      const roster=await c.query("SELECT ward_id,shift_code,duty_date,((now() AT TIME ZONE 'Asia/Kolkata')::date=duty_date AND (now() AT TIME ZONE 'Asia/Kolkata')::time < CASE shift_code WHEN 'M' THEN time '07:00' WHEN 'G' THEN time '09:00' WHEN 'E' THEN time '13:00' WHEN 'N' THEN time '19:00' ELSE time '00:00' END) too_early FROM duty_rosters WHERE hospital_id=$1 AND user_id=$2 AND (duty_date=(now() AT TIME ZONE 'Asia/Kolkata')::date OR (shift_code='N' AND duty_date=((now() AT TIME ZONE 'Asia/Kolkata')::date-1) AND (now() AT TIME ZONE 'Asia/Kolkata')::time < time '07:00')) ORDER BY CASE WHEN duty_date=((now() AT TIME ZONE 'Asia/Kolkata')::date-1) AND shift_code='N' THEN 0 ELSE 1 END LIMIT 1 FOR UPDATE",[user.hospital_id,user.id]);
      if(!roster.rowCount){await c.query("ROLLBACK");sendJson(response,409,{error:"no_roster_assigned"});return true;}
      if(roster.rows[0].shift_code==="OFF"){await c.query("ROLLBACK");sendJson(response,409,{error:"off_day"});return true;}
      if(roster.rows[0].too_early){await c.query("ROLLBACK");sendJson(response,409,{error:"too_early_for_shift"});return true;}
      const prior=await c.query("SELECT id FROM attendance_records WHERE hospital_id=$1 AND user_id=$2 AND duty_date=$3 LIMIT 1",[user.hospital_id,user.id,roster.rows[0].duty_date]);
      if(prior.rowCount){await c.query("ROLLBACK");sendJson(response,409,{error:"attendance_already_recorded_today"});return true;}
      const assignment=await c.query("SELECT id FROM staff_ward_assignments WHERE hospital_id=$1 AND user_id=$2 AND ward_id=$3 AND ended_at IS NULL",[user.hospital_id,user.id,roster.rows[0].ward_id]);
      if(!assignment.rowCount){await c.query("ROLLBACK");sendJson(response,409,{error:"no_active_ward_assignment"});return true;}
      const shiftStart={M:"07:00",G:"09:00",E:"13:00",N:"19:00"}[roster.rows[0].shift_code];
      const r=await c.query("INSERT INTO attendance_records(hospital_id,user_id,ward_id,duty_date,check_in_at,status) VALUES($1,$2,$3,$4,now(),CASE WHEN (now() AT TIME ZONE 'Asia/Kolkata')::date > $4::date OR (now() AT TIME ZONE 'Asia/Kolkata')::time > $5::time THEN 'late' ELSE 'present' END) RETURNING id,duty_date,ward_id,check_in_at,check_out_at,status",[user.hospital_id,user.id,roster.rows[0].ward_id,roster.rows[0].duty_date,shiftStart]);
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"attendance.check_in",entityType:"attendance",entityId:r.rows[0].id});
      await c.query("COMMIT");sendJson(response,200,{data:r.rows[0]});
    }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}return true;
  }
  if(pathname==="/api/v1/attendance/check-out"&&request.method==="POST"){
    requireRoles(user,["staff_nurse","ward_incharge"]);const c=await pool.connect();
    try{
      await c.query("BEGIN");
      const r=await c.query("WITH open_shift AS (SELECT id FROM attendance_records WHERE hospital_id=$1 AND user_id=$2 AND check_in_at IS NOT NULL AND check_out_at IS NULL ORDER BY check_in_at DESC LIMIT 1 FOR UPDATE) UPDATE attendance_records a SET check_out_at=now() FROM open_shift o WHERE a.id=o.id RETURNING a.id,a.duty_date,a.check_in_at,a.check_out_at,a.status",[user.hospital_id,user.id]);
      if(!r.rowCount){await c.query("ROLLBACK");sendJson(response,409,{error:"no_open_check_in"});return true;}
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"attendance.check_out",entityType:"attendance",entityId:r.rows[0].id});
      await c.query("COMMIT");sendJson(response,200,{data:r.rows[0]});
    }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}return true;
  }
  if(pathname==="/api/v1/attendance"&&request.method==="GET"){
    requireRoles(user,[...MANAGERS,"ward_incharge","staff_nurse"]);const params=[user.hospital_id];let scope="";
    if(user.role==="staff_nurse"){params.push(user.id);scope="AND a.user_id=$2";}
    else if(user.role==="ward_incharge"){params.push(user.id);scope="AND EXISTS(SELECT 1 FROM staff_ward_assignments s WHERE s.hospital_id=a.hospital_id AND s.user_id=$2 AND s.ward_id=a.ward_id AND s.ended_at IS NULL)";}
    const r=await pool.query("SELECT a.id,a.duty_date,a.check_in_at,a.check_out_at,a.status,u.id user_id,u.full_name,u.role,w.id ward_id,w.name ward_name FROM attendance_records a JOIN app_users u ON u.id=a.user_id AND u.hospital_id=a.hospital_id JOIN wards w ON w.id=a.ward_id AND w.hospital_id=a.hospital_id WHERE a.hospital_id=$1 "+scope+" ORDER BY a.duty_date DESC,a.check_in_at DESC LIMIT 1000",params);
    sendJson(response,200,{data:r.rows});return true;
  }
  if(pathname==="/api/v1/handovers"&&request.method==="GET"){
    requireRoles(user,STAFF);const params=[user.hospital_id];const scope=["staff_nurse","ward_incharge"].includes(user.role)?"AND EXISTS(SELECT 1 FROM staff_ward_assignments s WHERE s.hospital_id=h.hospital_id AND s.ward_id=h.ward_id AND s.user_id=$2 AND s.ended_at IS NULL)":"";if(scope)params.push(user.id);
    const r=await pool.query("SELECT h.id,h.ward_id,w.name ward_name,w.floor,w.room,d.name department_name,h.patient_id,p.local_patient_number,p.display_name patient_name,h.shift_code,h.handover_text,h.handover_payload,h.created_at,u.full_name created_by FROM handover_entries h JOIN wards w ON w.id=h.ward_id AND w.hospital_id=h.hospital_id JOIN departments d ON d.id=w.department_id AND d.hospital_id=w.hospital_id JOIN app_users u ON u.id=h.created_by AND u.hospital_id=h.hospital_id LEFT JOIN patients p ON p.id=h.patient_id AND p.hospital_id=h.hospital_id WHERE h.hospital_id=$1 "+scope+" ORDER BY h.created_at DESC LIMIT 500",params);
    sendJson(response,200,{data:r.rows});return true;
  }
  const ackList=pathname.match(/^\/api\/v1\/handovers\/([0-9a-f-]{36})\/acknowledgements$/i);
  if(ackList&&request.method==="GET"){
    requireRoles(user,STAFF);const params=[ackList[1],user.hospital_id];let scope="";
    if(["staff_nurse","ward_incharge"].includes(user.role)){params.push(user.id);scope="AND EXISTS(SELECT 1 FROM staff_ward_assignments own WHERE own.hospital_id=h.hospital_id AND own.user_id=$3 AND own.ward_id=h.ward_id AND own.ended_at IS NULL)";}
    const h=await pool.query("SELECT h.id FROM handover_entries h WHERE h.id=$1 AND h.hospital_id=$2 "+scope,params);
    if(!h.rowCount){sendJson(response,404,{error:"handover_not_found"});return true;}
    const r=await pool.query("SELECT a.id,a.acknowledged_by,u.full_name,u.role,a.acknowledged_at FROM handover_acknowledgements a JOIN app_users u ON u.id=a.acknowledged_by AND u.hospital_id=a.hospital_id WHERE a.hospital_id=$1 AND a.handover_id=$2 ORDER BY a.acknowledged_at",[user.hospital_id,ackList[1]]);
    sendJson(response,200,{data:r.rows});return true;
  }
  if(pathname==="/api/v1/handovers"&&request.method==="POST"){
    requireRoles(user,STAFF);const b=await readJson(request);const ward=String(b.ward_id??"");const shift=String(b.shift_code??"");const note=String(b.handover_text??"").trim();const patientId=b.patient_id?String(b.patient_id):null;
    const payload=b.handover_payload&&typeof b.handover_payload==="object"&&!Array.isArray(b.handover_payload)?b.handover_payload:{};
    const payloadKeys=["patient_condition","pending_tasks","medication_notes","equipment_status","important_medicine_notes","ward_common_notes"];
    const normalized={};for(const key of payloadKeys){if(payload[key]!=null&&typeof payload[key]!=="string"){sendJson(response,400,{error:"invalid_handover_field"});return true;}const value=String(payload[key]??"").trim();if(value.length>3000){sendJson(response,400,{error:"handover_field_too_long"});return true;}if(value)normalized[key]=value;}
    if(!/^[0-9a-f-]{36}$/i.test(ward)||(patientId&&!/^[0-9a-f-]{36}$/i.test(patientId))||!["M","G","E","N","OFF"].includes(shift)||!note||note.length>10000||JSON.stringify(normalized).length>16000){sendJson(response,400,{error:"invalid_handover"});return true;}
    if(["staff_nurse","ward_incharge"].includes(user.role)){const assigned=await pool.query("SELECT id FROM staff_ward_assignments WHERE hospital_id=$1 AND user_id=$2 AND ward_id=$3 AND ended_at IS NULL",[user.hospital_id,user.id,ward]);if(!assigned.rowCount){sendJson(response,403,{error:"ward_not_assigned"});return true;}}
    const c=await pool.connect();try{
      await c.query("BEGIN");
      if(patientId){const patient=await c.query("SELECT p.id FROM patients p JOIN patient_ward_assignments a ON a.patient_id=p.id AND a.hospital_id=p.hospital_id WHERE p.id=$1 AND p.hospital_id=$2 AND p.admission_status='admitted' AND a.ward_id=$3 AND a.ended_at IS NULL",[patientId,user.hospital_id,ward]);if(!patient.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"patient_not_in_ward"});return true;}}
      const r=await c.query("INSERT INTO handover_entries(hospital_id,ward_id,patient_id,shift_code,handover_text,handover_payload,created_by) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7) RETURNING id,ward_id,patient_id,shift_code,handover_text,handover_payload,created_at",[user.hospital_id,ward,patientId,shift,note,JSON.stringify(normalized),user.id]);
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"handover.created",entityType:"handover",entityId:r.rows[0].id});
      await c.query("COMMIT");sendJson(response,201,{data:r.rows[0]});
    }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}return true;
  }
  const ack=pathname.match(/^\/api\/v1\/handovers\/([0-9a-f-]{36})\/acknowledge$/i);
  if(ack&&request.method==="POST"){
    requireRoles(user,STAFF);const c=await pool.connect();
    try{
      await c.query("BEGIN");const exists=await c.query("SELECT id,ward_id FROM handover_entries WHERE id=$1 AND hospital_id=$2",[ack[1],user.hospital_id]);
      if(!exists.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"not_found"});return true;}
      if(["staff_nurse","ward_incharge"].includes(user.role)){const assigned=await c.query("SELECT id FROM staff_ward_assignments WHERE hospital_id=$1 AND user_id=$2 AND ward_id=$3 AND ended_at IS NULL",[user.hospital_id,user.id,exists.rows[0].ward_id]);if(!assigned.rowCount){await c.query("ROLLBACK");sendJson(response,403,{error:"ward_not_assigned"});return true;}}
      const r=await c.query("INSERT INTO handover_acknowledgements(hospital_id,handover_id,acknowledged_by) VALUES($1,$2,$3) ON CONFLICT(handover_id,acknowledged_by) DO NOTHING RETURNING id,acknowledged_at",[user.hospital_id,ack[1],user.id]);
      if(r.rowCount)await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"handover.acknowledged",entityType:"handover",entityId:ack[1]});
      await c.query("COMMIT");sendJson(response,200,{acknowledged:true,data:r.rows[0]??null});
    }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}return true;
  }
  return false;
}
