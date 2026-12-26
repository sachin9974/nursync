import { randomBytes } from "node:crypto";
import { loadConfig } from "./config.js";
import { createPool } from "./db.js";
import { hashPassword } from "./security.js";
import { pathToFileURL } from "node:url";

export async function seedDemo(pool,{enabled=process.env.NURSYNC_DEMO_MODE==="1"}={}) {
  if(!enabled)throw new Error("Demo seed is disabled. Set NURSYNC_DEMO_MODE=1 explicitly.");
  const counts=await pool.query("SELECT (SELECT count(*)::int FROM hospitals) hospitals,(SELECT count(*)::int FROM app_users) users");
  if(counts.rows[0].hospitals!==0||counts.rows[0].users!==0)throw new Error("Demo seed requires a fresh empty database. Existing hospital or user data was found.");
  const client=await pool.connect();const credentials=[];
  const password=()=>randomBytes(24).toString("base64url")+"aA1!";
  try{
    await client.query("BEGIN");
    const hospital=(await client.query("INSERT INTO hospitals(hospital_code,name) VALUES('DEMO','NurSync Demo Hospital') RETURNING id")).rows[0];
    const hospitalId=hospital.id;
    async function user(role,name,email){
      const secret=password();const digest=await hashPassword(secret);
      const row=(await client.query("INSERT INTO app_users(hospital_id,email,full_name,role,password_hash) VALUES($1,$2,$3,$4,$5) RETURNING id,role",[hospitalId,email,name,role,digest])).rows[0];
      credentials.push({role,email,password:secret});return row.id;
    }
    const ids={};
    ids.superAdmin=await user("super_admin","Demo Super Admin","superadmin@demo.nursync.test");
    ids.hospitalAdmin=await user("hospital_admin","Demo Hospital Admin","admin@demo.nursync.test");
    ids.hr=await user("hr_manager","Demo HR Manager","hr@demo.nursync.test");
    ids.ns=await user("nursing_superintendent","Demo Nursing Superintendent","ns@demo.nursync.test");
    ids.deputy=await user("deputy_superintendent","Demo Deputy Superintendent","deputy@demo.nursync.test");
    ids.supervisor=await user("assistant_nursing_superintendent","Demo Nursing Supervisor","supervisor@demo.nursync.test");
    ids.incharges=[];
    for(let i=1;i<=2;i++)ids.incharges.push(await user("ward_incharge","Demo Ward Incharge "+i,"incharge"+i+"@demo.nursync.test"));
    ids.nurses=[];
    for(let i=1;i<=4;i++)ids.nurses.push(await user("staff_nurse","Demo Staff Nurse "+i,"nurse"+i+"@demo.nursync.test"));

    const departmentNames=["Medicine","Surgery","Emergency","Critical Care","Maternity","Pediatrics"];
    const departments=[];
    for(const name of departmentNames)departments.push((await client.query("INSERT INTO departments(hospital_id,name) VALUES($1,$2) RETURNING id,name",[hospitalId,name])).rows[0]);
    const wardSpecs=[
      ["General Ward A",departments[0].id,"1st Floor","Room 101"],
      ["General Ward B",departments[0].id,"1st Floor","Room 102"],
      ["Surgical Ward",departments[1].id,"2nd Floor","Room 201"],
      ["Emergency Ward",departments[2].id,"Ground Floor","Room 001"],
      ["ICU",departments[3].id,"3rd Floor","Room 301"],
      ["Maternity Ward",departments[4].id,"2nd Floor","Room 205"],
      ["Pediatric Ward",departments[5].id,"2nd Floor","Room 206"]
    ];
    const wards=[];
    for(const [name,departmentId,floor,room] of wardSpecs)wards.push((await client.query("INSERT INTO wards(hospital_id,department_id,name,floor,room) VALUES($1,$2,$3,$4,$5) RETURNING id,name,floor,room,department_id",[hospitalId,departmentId,name,floor,room])).rows[0]);
    const beds=[];
    for(const ward of wards)for(let n=1;n<=4;n++)beds.push((await client.query("INSERT INTO beds(hospital_id,ward_id,bed_code) VALUES($1,$2,$3) RETURNING id,ward_id,bed_code",[hospitalId,ward.id,"B-"+String(n).padStart(2,"0")])).rows[0]);

    const assignments=[
      [ids.incharges[0],wards[0].id],[ids.incharges[1],wards[2].id],
      [ids.nurses[0],wards[0].id],[ids.nurses[1],wards[0].id],
      [ids.nurses[2],wards[2].id],[ids.nurses[3],wards[4].id]
    ];
    for(const [staffId,wardId] of assignments)await client.query("INSERT INTO staff_ward_assignments(hospital_id,user_id,ward_id,assigned_by) VALUES($1,$2,$3,$4)",[hospitalId,staffId,wardId,ids.ns]);

    const patientSpecs=[
      ["DEMO-P001","Demo Patient 001","female",wards[0],beds[0],ids.nurses[0]],
      ["DEMO-P002","Demo Patient 002","male",wards[0],beds[1],ids.nurses[1]],
      ["DEMO-P003","Demo Patient 003","female",wards[2],beds[8],ids.nurses[2]],
      ["DEMO-P004","Demo Patient 004","male",wards[4],beds[16],ids.nurses[3]],
      ["DEMO-P005","Demo Patient 005","female",wards[0],beds[2],ids.nurses[0]],
      ["DEMO-P006","Demo Patient 006","male",wards[0],beds[3],ids.nurses[1]],
      ["DEMO-P007","Demo Patient 007","female",wards[2],beds[9],ids.nurses[2]]
    ];
    const patients=[];
    for(const [number,name,sex,ward,bed,nurse] of patientSpecs){
      const patient=(await client.query("INSERT INTO patients(hospital_id,local_patient_number,display_name,sex,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id,local_patient_number,display_name",[hospitalId,number,name,sex,ids.hospitalAdmin])).rows[0];
      await client.query("INSERT INTO patient_ward_assignments(hospital_id,patient_id,ward_id,bed_id,assigned_by,assigned_staff_user_id) VALUES($1,$2,$3,$4,$5,$6)",[hospitalId,patient.id,ward.id,bed.id,ids.hospitalAdmin,nurse]);
      patients.push(patient);
    }
    const invalidAssignments=await client.query("SELECT count(*)::int invalid_count FROM patient_ward_assignments a LEFT JOIN staff_ward_assignments s ON s.hospital_id=a.hospital_id AND s.user_id=a.assigned_staff_user_id AND s.ward_id=a.ward_id AND s.ended_at IS NULL WHERE a.hospital_id=$1 AND a.ended_at IS NULL AND a.assigned_staff_user_id IS NOT NULL AND s.id IS NULL",[hospitalId]);
    if(invalidAssignments.rows[0].invalid_count!==0)throw new Error("Demo patient assignment must match the nurse's active ward assignment.");

    await client.query("INSERT INTO employee_id_counters(hospital_id,last_value) VALUES($1,4)",[hospitalId]);
    const year=new Intl.DateTimeFormat("en",{timeZone:"Asia/Kolkata",year:"2-digit"}).format(new Date());
    const profiles=[];
    for(let i=0;i<ids.nurses.length;i++){
      const employeeId="NUR-DEMO-"+year+"-"+String(i+1).padStart(4,"0");
      await client.query("INSERT INTO employee_id_reservations(hospital_id,employee_id,status,reserved_by,linked_user_id,linked_at) VALUES($1,$2,'linked',$3,$4,now())",[hospitalId,employeeId,ids.hr,ids.nurses[i]]);
      const profile=(await client.query("INSERT INTO employee_profiles(hospital_id,user_id,employee_id,title,gender,phone,designation,date_of_joining,qualification,nursing_registration_number,previous_experience,previous_employer,submission_status,submitted_at,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$6,'Staff Nurse',CURRENT_DATE-180,'GNM','GNC-DEMO-' || $7::text,false,NULL,$8,CASE WHEN $8='submitted' THEN now() ELSE NULL END,$9,$9) RETURNING id,user_id,employee_id",[hospitalId,ids.nurses[i],employeeId,i===1?"Staff Brother":"Staff Sister",i===1?"male":"female","+91-900000000"+(i+1),String(i+1),i<2?"submitted":"draft",ids.hr])).rows[0];
      profiles.push(profile);
    }
    const samplePdf=Buffer.from("%PDF-1.4\\n% NurSync synthetic demo document\\n1 0 obj<<>>endobj\\ntrailer<<>>\\n%%EOF\\n");
    const mandatoryTypes=["identity_proof","passport_photo","class_10_marksheet","class_12_marksheet","nursing_qualification_certificate","nursing_marksheet","nursing_registration_certificate"];
    for(let i=0;i<profiles.length;i++){
      const types=i<2?mandatoryTypes:["identity_proof"];
      for(const type of types){
        const pending=(i===0&&(type==="identity_proof"||type==="nursing_registration_certificate"))||(i===1&&type==="passport_photo");
        const status=pending?"pending":"approved";
        await client.query("INSERT INTO employee_documents(hospital_id,employee_profile_id,document_type,file_name,mime_type,byte_size,file_data,verification_status,uploaded_by,reviewed_by,reviewed_at) VALUES($1,$2,$3,$4,'application/pdf',$5,$6,$7::text,$8::uuid,CASE WHEN $7::text='approved' THEN $8::uuid ELSE NULL::uuid END,CASE WHEN $7::text='approved' THEN now() ELSE NULL END)",[hospitalId,profiles[i].id,type,"demo-"+type+"-"+(i+1)+".pdf",samplePdf.length,samplePdf,status,ids.hr]);
      }
    }

    await client.query("INSERT INTO duty_rosters(hospital_id,user_id,ward_id,duty_date,shift_code,assigned_by) VALUES($1,$2,$3,(now() AT TIME ZONE 'Asia/Kolkata')::date,'M',$4),($1,$5,$3,(now() AT TIME ZONE 'Asia/Kolkata')::date,'G',$4),($1,$6,$7,(now() AT TIME ZONE 'Asia/Kolkata')::date,'E',$4),($1,$8,$9,(now() AT TIME ZONE 'Asia/Kolkata')::date,'N',$4),($1,$10,$3,(now() AT TIME ZONE 'Asia/Kolkata')::date,'OFF',$4)",[hospitalId,ids.nurses[0],wards[0].id,ids.ns,ids.nurses[1],ids.nurses[2],wards[2].id,ids.nurses[3],wards[4].id,ids.incharges[0]]);
    await client.query("INSERT INTO attendance_records(hospital_id,user_id,duty_date,ward_id,check_in_at,status) VALUES($1,$2,(now() AT TIME ZONE 'Asia/Kolkata')::date,$3,now()-interval '2 hours','present'),($1,$4,(now() AT TIME ZONE 'Asia/Kolkata')::date,$3,now()-interval '90 minutes','late'),($1,$5,(now() AT TIME ZONE 'Asia/Kolkata')::date,$6,now()-interval '3 hours','present'),($1,$7,(now() AT TIME ZONE 'Asia/Kolkata')::date,$8,now()-interval '1 hour','present')",[hospitalId,ids.nurses[0],wards[0].id,ids.nurses[1],ids.nurses[2],wards[2].id,ids.incharges[0],wards[0].id]);
    await client.query("INSERT INTO attendance_records(hospital_id,user_id,duty_date,ward_id,check_in_at,check_out_at,status) VALUES($1,$2,(now() AT TIME ZONE 'Asia/Kolkata')::date-1,$3,now()-interval '1 day 8 hours',now()-interval '1 day 2 hours','present')",[hospitalId,ids.nurses[3],wards[4].id]);

    const handover=(await client.query("INSERT INTO handover_entries(hospital_id,ward_id,patient_id,shift_code,handover_text,handover_payload,created_by) VALUES($1,$2,$3,'N','Synthetic night shift handover for demonstration.',$4::jsonb,$5) RETURNING id",[hospitalId,wards[0].id,patients[0].id,JSON.stringify({patient_condition:"Stable",pending_tasks:"Repeat vital signs at next round",equipment_status:"Oxygen monitor working; one suction machine needs service",important_medicine_notes:"Check emergency medicine stock",ward_common_notes:"Bed B-04 is being cleaned"}),ids.nurses[0]])).rows[0];
    await client.query("INSERT INTO handover_acknowledgements(hospital_id,handover_id,acknowledged_by) VALUES($1,$2,$3)",[hospitalId,handover.id,ids.nurses[1]]);

    await client.query("INSERT INTO leave_requests(hospital_id,user_id,leave_type,start_date,end_date,reason,status,reviewed_by,reviewed_at) VALUES($1,$2,'casual',CURRENT_DATE+3,CURRENT_DATE+4,'Synthetic demo leave request','pending',NULL,NULL),($1,$3,'sick',CURRENT_DATE-2,CURRENT_DATE-1,'Synthetic demo sick leave','approved',$4,now())",[hospitalId,ids.nurses[2],ids.nurses[3],ids.hr]);
    await client.query("INSERT INTO audit_events(hospital_id,actor_user_id,action,entity_type,metadata) VALUES($1,$2,'demo.seeded','hospital',$3::jsonb)",[hospitalId,ids.hospitalAdmin,JSON.stringify({synthetic_data:true,patient_count:patients.length,staff_count:ids.nurses.length})]);
    await client.query("COMMIT");
    return {hospital:"NurSync Demo Hospital",credentials,patients:patients.length,staff:ids.nurses.length,wards:wards.length};
  }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const config=loadConfig();const pool=createPool(config.databaseUrl);
  try{
    const result=await seedDemo(pool);
    process.stdout.write("Synthetic demo data created for "+result.hospital+".\n");
    process.stdout.write("Use these one-time demo credentials, then change each password after sign-in:\n");
    for(const item of result.credentials)process.stdout.write(item.role+" | "+item.email+" | "+item.password+"\n");
    process.stdout.write("Demo patients: "+result.patients+"; Staff Nurses: "+result.staff+"; Wards: "+result.wards+"\n");
    process.stdout.write("DEMO ONLY — never use for real patient care or production.\n");
  }finally{await pool.end();}
}
