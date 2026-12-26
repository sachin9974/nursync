import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import {hashPassword,verifyPassword} from "../src/security.js";
const url=process.env.NURSYNC_TEST_DATABASE_URL;
test("PostgreSQL schema enforces singleton hospital, approved roles and tenant-scoped records",{skip:!url},async()=>{
  const pool=new pg.Pool({connectionString:url});const c=await pool.connect();
  const expectRejected=async(sql,args=[])=>{await c.query("SAVEPOINT expected_failure");await assert.rejects(()=>c.query(sql,args));await c.query("ROLLBACK TO SAVEPOINT expected_failure");await c.query("RELEASE SAVEPOINT expected_failure");};
  try{
    await c.query("BEGIN");
    const h=await c.query("INSERT INTO hospitals(hospital_code,name) VALUES('TEST','Test Hospital') RETURNING id");const hospitalId=h.rows[0].id;
    const hash=await hashPassword("test-password-strong-123");assert.equal(await verifyPassword("test-password-strong-123",hash),true);
    const u=await c.query("INSERT INTO app_users(hospital_id,email,full_name,role,password_hash) VALUES($1,'admin@test.local','Test Admin','hospital_admin',$2) RETURNING id",[hospitalId,hash]);
    const dept=await c.query("INSERT INTO departments(hospital_id,name) VALUES($1,'Medicine') RETURNING id",[hospitalId]);
    const ward=await c.query("INSERT INTO wards(hospital_id,department_id,name,floor,room) VALUES($1,$2,'Ward A','2nd Floor','Room 204') RETURNING id,floor,room",[hospitalId,dept.rows[0].id]);
    assert.equal(ward.rows[0].floor,"2nd Floor");assert.equal(ward.rows[0].room,"Room 204");
    const p=await c.query("INSERT INTO patients(hospital_id,local_patient_number,display_name,created_by) VALUES($1,'P-001','Synthetic Patient',$2) RETURNING id",[hospitalId,u.rows[0].id]);
    await c.query("INSERT INTO patient_ward_assignments(hospital_id,patient_id,ward_id,assigned_by) VALUES($1,$2,$3,$4)",[hospitalId,p.rows[0].id,ward.rows[0].id,u.rows[0].id]);
    const late=await c.query("INSERT INTO attendance_records(hospital_id,user_id,ward_id,status) VALUES($1,$2,$3,'late') RETURNING status",[hospitalId,u.rows[0].id,ward.rows[0].id]);
    assert.equal(late.rows[0].status,"late");
    const handoverPayload={patient_condition:"Stable",pending_tasks:"Repeat observations",equipment_status:"Suction machine not working",important_medicine_notes:"Emergency stock check",ward_common_notes:"Room 204 cleaned"};
    const handover=await c.query("INSERT INTO handover_entries(hospital_id,ward_id,shift_code,handover_text,handover_payload,created_by) VALUES($1,$2,'N','Night handover',$3::jsonb,$4) RETURNING handover_payload",[hospitalId,ward.rows[0].id,JSON.stringify(handoverPayload),u.rows[0].id]);
    assert.equal(handover.rows[0].handover_payload.equipment_status,handoverPayload.equipment_status);
    await c.query("INSERT INTO handover_acknowledgements(hospital_id,handover_id,acknowledged_by) SELECT $1,id,$2 FROM handover_entries WHERE hospital_id=$1 AND created_by=$2",[hospitalId,u.rows[0].id]);
    await c.query("INSERT INTO audit_events(hospital_id,actor_user_id,action,entity_type,entity_id) VALUES($1,$2,'test.created','patient',$3)",[hospitalId,u.rows[0].id,p.rows[0].id]);
    const grants=await c.query("SELECT has_table_privilege('nursync_app','schema_migrations','SELECT') can_read_migrations, has_table_privilege('nursync_app','schema_migrations','INSERT') can_write_migrations, has_table_privilege('nursync_app','audit_events','UPDATE') can_update_audit");
    assert.equal(grants.rows[0].can_read_migrations,true);
    assert.equal(grants.rows[0].can_write_migrations,false);
    assert.equal(grants.rows[0].can_update_audit,false);
    await expectRejected("UPDATE audit_events SET action='tampered' WHERE hospital_id=$1",[hospitalId]);
    await expectRejected("INSERT INTO app_users(hospital_id,email,full_name,role,password_hash) VALUES($1,'bad@test.local','Bad Role','quality_manager',$2)",[hospitalId,hash]);
    await expectRejected("INSERT INTO hospitals(hospital_code,name) VALUES('TEST2','Second Hospital')");
    await expectRejected("INSERT INTO patients(hospital_id,local_patient_number,display_name,created_by) VALUES($1,'P-002','Cross Tenant',$2)",["00000000-0000-0000-0000-000000000001",u.rows[0].id]);
    await c.query("ROLLBACK");
  }catch(e){try{await c.query("ROLLBACK");}catch{}throw e;}finally{c.release();await pool.end();}
});
