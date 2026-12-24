import { createServer as createHttpServer } from "node:http";
import { loadConfig } from "./config.js";
import { createPool } from "./db.js";
import { createRepository } from "./repository.js";
import { verifyPassword,newSessionToken } from "./security.js";
import { readJson,bearerToken,sendJson } from "./http.js";
import { handleClinicalRoute } from "./clinical-routes.js";

const VERSION="0.2.0";
const loginAttempts=new Map();
function allowLogin(ip){
  const now=Date.now();const entry=loginAttempts.get(ip);
  if(!entry||now-entry.startedAt>60000){loginAttempts.set(ip,{startedAt:now,count:1});return true;}
  entry.count+=1;return entry.count<=10;
}
export function createNurSyncServer({pool,config,readiness=async()=>false}={}){
  const repo=pool?createRepository(pool):null;
  return createHttpServer(async(request,response)=>{
    const url=new URL(request.url??"/","http://localhost");const pathname=url.pathname;
    if(pathname==="/health/live"&&request.method==="GET")return sendJson(response,200,{status:"live",service:"nursync",version:VERSION});
    if(pathname==="/health/ready"&&request.method==="GET"){
      let ready=false;try{ready=Boolean(pool)&&await readiness()===true;}catch{ready=false;}
      return sendJson(response,ready?200:503,{status:ready?"ready":"not_ready",service:"nursync",version:VERSION});
    }
    if(!pool||!repo)return sendJson(response,503,{error:"service_not_configured"});
    if(pathname==="/api/v1/auth/login"&&request.method==="POST"){
      const ip=request.socket.remoteAddress??"unknown";
      if(!allowLogin(ip))return sendJson(response,429,{error:"too_many_attempts"});
      try{
        const body=await readJson(request,16384);const email=String(body.email??"").trim().toLowerCase();const password=String(body.password??"");
        if(email.length>254||password.length>256)return sendJson(response,400,{error:"invalid_credentials"});
        const user=await repo.authenticate(email,hash=>verifyPassword(password,hash));
        if(!user)return sendJson(response,401,{error:"invalid_credentials"});
        loginAttempts.delete(ip);
        const token=newSessionToken();const expiresAt=new Date(Date.now()+config.sessionHours*3600000);
        await repo.createSession(user,token,expiresAt);
        return sendJson(response,200,{token,expires_at:expiresAt.toISOString(),user:{id:user.id,hospital_id:user.hospital_id,email:user.email,full_name:user.full_name,role:user.role}});
      }catch(error){return sendJson(response,error.status??500,{error:error.code??"login_failed"});}
    }
    const token=bearerToken(request);const user=token?await repo.findSession(token):null;
    if(pathname==="/api/v1/auth/me"&&request.method==="GET")return user?sendJson(response,200,{user}):sendJson(response,401,{error:"unauthorized"});
    if(pathname==="/api/v1/auth/logout"&&request.method==="POST"){if(token)await repo.revokeSession(token);return sendJson(response,200,{signed_out:true});}
    if(pathname==="/api/v1/hospital"&&request.method==="GET"){
      if(!user)return sendJson(response,401,{error:"unauthorized"});
      const r=await pool.query("SELECT id,hospital_code,name FROM hospitals WHERE id=$1",[user.hospital_id]);
      return sendJson(response,200,{data:r.rows[0]??null});
    }
    try{
      const handled=await handleClinicalRoute({request,response,user,pool,pathname});
      if(handled)return;
      return sendJson(response,404,{error:"not_found"});
    }catch(error){
      const status=Number.isInteger(error.status)?error.status:500;
      if(status>=500)process.stderr.write("NurSync request failed: "+String(error.message??error)+"\n");
      return sendJson(response,status,{error:error.code??(status===500?"internal_error":"request_failed")});
    }
  });
}
if(import.meta.url===new URL(process.argv[1]??"","file:").href){
  const config=loadConfig();const pool=createPool(config.databaseUrl);
  const readiness=async()=>{
    await pool.query("SELECT 1");
    const m=await pool.query("SELECT to_regclass('public.schema_migrations') table_name");
    const h=await pool.query("SELECT count(*)::int count FROM hospitals");
    const a=await pool.query("SELECT count(*)::int count FROM app_users WHERE role='hospital_admin' AND is_active=true");
    return Boolean(m.rows[0].table_name)&&h.rows[0].count===1&&a.rows[0].count>=1;
  };
  const server=createNurSyncServer({pool,config,readiness});
  server.listen(config.port,config.host,()=>process.stdout.write(`NurSync server listening on ${config.host}:${config.port}\n`));
  const shutdown=()=>server.close(async()=>{await pool.end();process.exit(0);});
  process.on("SIGTERM",shutdown);process.on("SIGINT",shutdown);
}
