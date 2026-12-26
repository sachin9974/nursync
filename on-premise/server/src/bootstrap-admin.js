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
function validIdentity(email,name){
  return Boolean(email&&name&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&name.length>=2&&name.length<=160);
}
const pool=createPool(config.databaseUrl);
try{
  const hospital=await pool.query("INSERT INTO hospitals(hospital_code,name) VALUES($1,$2) ON CONFLICT(hospital_code) DO UPDATE SET name=EXCLUDED.name RETURNING id",[config.bootstrapHospitalCode,config.bootstrapHospitalName]);
  const hospitalId=hospital.rows[0].id;
  async function createAccount(role,emailValue,nameValue,label,required){
    const existing=await pool.query("SELECT id FROM app_users WHERE hospital_id=$1 AND role=$2 AND is_active=true LIMIT 1",[hospitalId,role]);
    if(existing.rowCount){stdout.write(label+" already exists; bootstrap skipped.\n");return;}
    const email=String(emailValue??"").trim().toLowerCase();const name=String(nameValue??"").trim();
    if(!email&&!name&&!required){stdout.write("Optional "+label+" bootstrap not requested.\n");return;}
    if(!validIdentity(email,name))throw new Error("Set a valid email and name for "+label+" bootstrap");
    const password=await readPassword("Create "+label+" password (12+ chars): ");
    const confirmation=await readPassword("Confirm "+label+" password: ");
    if(password!==confirmation)throw new Error(label+" passwords do not match");
    const passwordHash=await hashPassword(password);const client=await pool.connect();
    try{
      await client.query("BEGIN");
      const created=await client.query("INSERT INTO app_users(hospital_id,email,full_name,role,password_hash) VALUES($1,$2,$3,$4,$5) RETURNING id",[hospitalId,email,name,role,passwordHash]);
      const action=role==="hospital_admin"?"account.initial_admin_created":"account.initial_super_admin_created";
      await client.query("INSERT INTO audit_events(hospital_id,actor_user_id,action,entity_type,entity_id) VALUES($1,$2,$3,'user',$2)",[hospitalId,created.rows[0].id,action]);
      await client.query("COMMIT");stdout.write(label+" created. Remove bootstrap variables and protect the credentials.\n");
    }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
  }
  await createAccount("hospital_admin",process.env.NURSYNC_ADMIN_EMAIL,process.env.NURSYNC_ADMIN_NAME,"Hospital Admin",true);
  await createAccount("super_admin",process.env.NURSYNC_SUPER_ADMIN_EMAIL,process.env.NURSYNC_SUPER_ADMIN_NAME,"optional Super Admin",false);
}finally{await pool.end();}
