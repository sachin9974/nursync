import { loadConfig } from "./config.js";
import { createPool } from "./db.js";
import { hashPassword } from "./security.js";
import { createInterface } from "node:readline/promises";
import { stdin,stdout } from "node:process";
const config=loadConfig();
async function readPassword(prompt){
  if(!stdin.isTTY){
    const rl=createInterface({input:stdin,output:stdout});
    try{return await rl.question(prompt);}finally{rl.close();}
  }
  stdout.write(prompt);
  stdin.setRawMode(true);stdin.setEncoding("utf8");stdin.resume();
  return new Promise((resolve,reject)=>{
    let value="";
    const cleanup=()=>{stdin.setRawMode(false);stdin.pause();stdin.removeListener("data",onData);stdout.write("\n");};
    const onData=chunk=>{
      for(const char of chunk){
        if(char==="\u0003"){cleanup();reject(new Error("Bootstrap cancelled"));return;}
        if(char==="\r"||char==="\n"){cleanup();resolve(value);return;}
        if(char==="\u007f"||char==="\b"){value=value.slice(0,-1);continue;}
        if(char>=" ")value+=char;
      }
    };
    stdin.on("data",onData);
  });
}
const pool=createPool(config.databaseUrl);
try{
  const existing=await pool.query("SELECT u.id FROM app_users u JOIN hospitals h ON h.id=u.hospital_id WHERE h.hospital_code=$1 AND u.role='hospital_admin' AND u.is_active=true LIMIT 1",[config.bootstrapHospitalCode]);
  if(existing.rowCount){stdout.write("Hospital Admin already exists; bootstrap skipped.\n");}
  else{
    const email=process.env.NURSYNC_ADMIN_EMAIL?.trim().toLowerCase();const name=process.env.NURSYNC_ADMIN_NAME?.trim();
    if(!email||!name||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||name.length<2||name.length>160)throw new Error("Set a valid NURSYNC_ADMIN_EMAIL and NURSYNC_ADMIN_NAME for the first bootstrap");
    const password=await readPassword("Create initial Hospital Admin password (12+ chars): ");
    const confirmation=await readPassword("Confirm password: ");
    if(password!==confirmation)throw new Error("Passwords do not match");
    const passwordHash=await hashPassword(password);const client=await pool.connect();
    try{
      await client.query("BEGIN");
      const hospital=await client.query("INSERT INTO hospitals(hospital_code,name) VALUES($1,$2) ON CONFLICT(hospital_code) DO UPDATE SET name=EXCLUDED.name RETURNING id",[config.bootstrapHospitalCode,config.bootstrapHospitalName]);
      const created=await client.query("INSERT INTO app_users(hospital_id,email,full_name,role,password_hash) VALUES($1,$2,$3,'hospital_admin',$4) RETURNING id",[hospital.rows[0].id,email,name,passwordHash]);
      await client.query("INSERT INTO audit_events(hospital_id,actor_user_id,action,entity_type,entity_id) VALUES($1,$2,'account.initial_admin_created','user',$2)",[hospital.rows[0].id,created.rows[0].id]);
      await client.query("COMMIT");stdout.write("Initial Hospital Admin created. Remove bootstrap variables and protect the credentials.\n");
    }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
  }
}finally{await pool.end();}
