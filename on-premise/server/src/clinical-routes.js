import { writeAudit } from "./audit.js";
import { requireRoles } from "./authorization.js";
import { readJson,sendJson } from "./http.js";
const STAFF=["nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge","staff_nurse"];
const MANAGERS=["hospital_admin","nursing_superintendent","deputy_superintendent","assistant_nursing_superintendent","ward_incharge"];
export async function handleClinicalRoute({request,response,user,pool,pathname}){
  if(pathname==="/api/v1/departments"&&request.method==="GET"){
    requireRoles(user,STAFF);
    const r=await pool.query("SELECT id,name FROM departments WHERE hospital_id=$1 AND is_active=true ORDER BY name",[user.hospital_id]);
    sendJson(response,200,{data:r.rows});return true;
  }
  if(pathname==="/api/v1/wards"&&request.method==="GET"){
    requireRoles(user,STAFF);
    const r=await pool.query(`SELECT w.id,w.name,w.floor,d.name department_name FROM wards w JOIN departments d ON d.id=w.department_id AND d.hospital_id=w.hospital_id WHERE w.hospital_id=$1 AND w.is_active=true ORDER BY d.name,w.name`,[user.hospital_id]);
    sendJson(response,200,{data:r.rows});return true;
  }
  if(pathname==="/api/v1/patients"&&request.method==="GET"){
    requireRoles(user,STAFF);
    const params=[user.hospital_id];let scope="";
    if(user.role==="staff_nurse"){
      params.push(user.id);
      scope="AND EXISTS(SELECT 1 FROM patient_ward_assignments a WHERE a.patient_id=p.id AND a.hospital_id=p.hospital_id AND a.ended_at IS NULL AND EXISTS(SELECT 1 FROM app_users u WHERE u.id=$2 AND u.hospital_id=a.hospital_id))";
    }else if(user.role==="ward_incharge"){
      scope="AND EXISTS(SELECT 1 FROM patient_ward_assignments a WHERE a.patient_id=p.id AND a.hospital_id=p.hospital_id AND a.ended_at IS NULL)";
    }
    const r=await pool.query(`SELECT p.id,p.local_patient_number,p.display_name,p.admission_status,p.admitted_at,w.name ward_name,b.bed_code FROM patients p LEFT JOIN patient_ward_assignments a ON a.patient_id=p.id AND a.hospital_id=p.hospital_id AND a.ended_at IS NULL LEFT JOIN wards w ON w.id=a.ward_id AND w.hospital_id=a.hospital_id LEFT JOIN beds b ON b.id=a.bed_id AND b.hospital_id=a.hospital_id WHERE p.hospital_id=$1 AND p.admission_status='admitted' ${scope} ORDER BY p.admitted_at DESC LIMIT 500`,params);
    sendJson(response,200,{data:r.rows});return true;
  }
  if(pathname==="/api/v1/patients"&&request.method==="POST"){
    requireRoles(user,["hospital_admin"]);
    const b=await readJson(request);const no=String(b.local_patient_number??"").trim();const name=String(b.display_name??"").trim();
    if(!/^[A-Za-z0-9-]{2,32}$/.test(no)||name.length<2||name.length>160){sendJson(response,400,{error:"invalid_patient_details"});return true;}
    const c=await pool.connect();try{await c.query("BEGIN");
      const r=await c.query("INSERT INTO patients(hospital_id,local_patient_number,display_name,created_by) VALUES($1,$2,$3,$4) RETURNING id,local_patient_number,display_name,admission_status,admitted_at",[user.hospital_id,no,name,user.id]);
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"patient.admitted",entityType:"patient",entityId:r.rows[0].id});
      await c.query("COMMIT");sendJson(response,201,{data:r.rows[0]});
    }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}return true;
  }
  if(pathname==="/api/v1/attendance/check-in"&&request.method==="POST"){
    requireRoles(user,["staff_nurse","ward_incharge"]);const c=await pool.connect();
    try{await c.query("BEGIN");const r=await c.query(`INSERT INTO attendance_records(hospital_id,user_id,check_in_at,status) VALUES($1,$2,now(),'present') ON CONFLICT(user_id,duty_date) DO UPDATE SET check_in_at=COALESCE(attendance_records.check_in_at,now()) RETURNING id,duty_date,check_in_at,check_out_at,status`,[user.hospital_id,user.id]);
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"attendance.check_in",entityType:"attendance",entityId:r.rows[0].id});await c.query("COMMIT");sendJson(response,200,{data:r.rows[0]});
    }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}return true;
  }
  if(pathname==="/api/v1/attendance/check-out"&&request.method==="POST"){
    requireRoles(user,["staff_nurse","ward_incharge"]);const c=await pool.connect();
    try{await c.query("BEGIN");const r=await c.query("UPDATE attendance_records SET check_out_at=now() WHERE hospital_id=$1 AND user_id=$2 AND duty_date=CURRENT_DATE AND check_in_at IS NOT NULL AND check_out_at IS NULL RETURNING id,duty_date,check_in_at,check_out_at,status",[user.hospital_id,user.id]);
      if(!r.rowCount){await c.query("ROLLBACK");sendJson(response,409,{error:"no_open_check_in"});return true;}
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"attendance.check_out",entityType:"attendance",entityId:r.rows[0].id});await c.query("COMMIT");sendJson(response,200,{data:r.rows[0]});
    }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}return true;
  }
  if(pathname==="/api/v1/attendance"&&request.method==="GET"){
    requireRoles(user,MANAGERS);const r=await pool.query(`SELECT a.id,a.duty_date,a.check_in_at,a.check_out_at,a.status,u.full_name,u.role FROM attendance_records a JOIN app_users u ON u.id=a.user_id AND u.hospital_id=a.hospital_id WHERE a.hospital_id=$1 ORDER BY a.duty_date DESC,a.check_in_at DESC LIMIT 1000`,[user.hospital_id]);
    sendJson(response,200,{data:r.rows});return true;
  }
  if(pathname==="/api/v1/handovers"&&request.method==="GET"){
    requireRoles(user,STAFF);const r=await pool.query(`SELECT h.id,h.ward_id,w.name ward_name,h.patient_id,h.shift_code,h.handover_text,h.created_at,u.full_name created_by FROM handover_entries h JOIN wards w ON w.id=h.ward_id AND w.hospital_id=h.hospital_id JOIN app_users u ON u.id=h.created_by AND u.hospital_id=h.hospital_id WHERE h.hospital_id=$1 ORDER BY h.created_at DESC LIMIT 500`,[user.hospital_id]);
    sendJson(response,200,{data:r.rows});return true;
  }
  if(pathname==="/api/v1/handovers"&&request.method==="POST"){
    requireRoles(user,STAFF);const b=await readJson(request);const ward=String(b.ward_id??"");const shift=String(b.shift_code??"");const note=String(b.handover_text??"").trim();
    if(!/^[0-9a-f-]{36}$/i.test(ward)||!["M","G","E","N","OFF"].includes(shift)||!note||note.length>10000){sendJson(response,400,{error:"invalid_handover"});return true;}
    const c=await pool.connect();try{await c.query("BEGIN");const r=await c.query("INSERT INTO handover_entries(hospital_id,ward_id,patient_id,shift_code,handover_text,created_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,ward_id,patient_id,shift_code,handover_text,created_at",[user.hospital_id,ward,b.patient_id??null,shift,note,user.id]);
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"handover.created",entityType:"handover",entityId:r.rows[0].id});await c.query("COMMIT");sendJson(response,201,{data:r.rows[0]});
    }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}return true;
  }
  const ack=pathname.match(/^\/api\/v1\/handovers\/([0-9a-f-]{36})\/acknowledge$/i);
  if(ack&&request.method==="POST"){
    requireRoles(user,STAFF);const c=await pool.connect();try{await c.query("BEGIN");const exists=await c.query("SELECT id FROM handover_entries WHERE id=$1 AND hospital_id=$2",[ack[1],user.hospital_id]);
      if(!exists.rowCount){await c.query("ROLLBACK");sendJson(response,404,{error:"not_found"});return true;}
      const r=await c.query("INSERT INTO handover_acknowledgements(hospital_id,handover_id,acknowledged_by) VALUES($1,$2,$3) ON CONFLICT(handover_id,acknowledged_by) DO NOTHING RETURNING id,acknowledged_at",[user.hospital_id,ack[1],user.id]);
      await writeAudit(c,{hospitalId:user.hospital_id,actorId:user.id,action:"handover.acknowledged",entityType:"handover",entityId:ack[1]});await c.query("COMMIT");sendJson(response,200,{acknowledged:true,data:r.rows[0]??null});
    }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}return true;
  }
  return false;
}
