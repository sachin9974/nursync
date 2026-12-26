import {createServer as createHttpServer} from "node:http";
import {loadConfig} from "./config.js";
import {createPool} from "./db.js";
import {createRepository} from "./repository.js";
import {verifyPassword,newSessionToken,newInvitationToken,hashToken,hashPassword} from "./security.js";
import {readJson,bearerToken,sendJson} from "./http.js";
import {handleClinicalRoute} from "./clinical-routes.js";
import {handleHrRoute} from "./hr-routes.js";

const VERSION="0.4.0";
const attempts=new Map();
function rateAllowed(ip){
  const now=Date.now();
  if(attempts.size>5000){for(const [key,value] of attempts)if(now-value.started>60000)attempts.delete(key);}
  const item=attempts.get(ip);
  if(!item||now-item.started>60000){attempts.set(ip,{started:now,count:1});return true;}
  item.count+=1;return item.count<=10;
}
function clientIp(request){const realIp=request.headers["x-real-ip"];if(typeof realIp==="string"&&realIp.trim())return realIp.trim().slice(0,64);return request.socket.remoteAddress??"unknown";}
async function handleRequest(request,response,{pool,repo,config,readiness}){
  const url=new URL(request.url??"/","http://localhost");const pathname=url.pathname;
  if(pathname==="/health/live"&&request.method==="GET")return sendJson(response,200,{status:"live",service:"nursync",version:VERSION});
  if(pathname==="/health/ready"&&request.method==="GET"){
    let ready=false;
    try{
      if(pool&&readiness)ready=await readiness()===true;
      else if(pool){
        await pool.query("SELECT 1");
        const m=await pool.query("SELECT to_regclass('public.schema_migrations') table_name");
        const h=await pool.query("SELECT count(*)::int count FROM hospitals");
        const a=await pool.query("SELECT count(*)::int count FROM app_users WHERE role='hospital_admin' AND is_active=true");
        ready=Boolean(m.rows[0].table_name)&&h.rows[0].count===1&&a.rows[0].count>=1;
      }
    }catch{ready=false;}
    return sendJson(response,ready?200:503,{status:ready?"ready":"not_ready",service:"nursync",version:VERSION});
  }
  if(!pool||!repo)return sendJson(response,503,{error:"service_not_configured"});
  if(pathname==="/api/v1/auth/login"&&request.method==="POST"){
    const ip=clientIp(request);
    const body=await readJson(request,16384);const email=String(body.email??"").trim().toLowerCase();const password=String(body.password??"");
    if(!rateAllowed("ip:"+ip)||!rateAllowed("account:"+email))return sendJson(response,429,{error:"too_many_attempts"});
    if(email.length>254||password.length>256)return sendJson(response,400,{error:"invalid_credentials"});
    const user=await repo.authenticate(email,hash=>verifyPassword(password,hash));
    if(!user)return sendJson(response,401,{error:"invalid_credentials"});
    attempts.delete(ip);
    const token=newSessionToken();const expiresAt=new Date(Date.now()+config.sessionHours*3600000);
    await repo.createSession(user,token,expiresAt);
    return sendJson(response,200,{token,expires_at:expiresAt.toISOString(),user:{id:user.id,hospital_id:user.hospital_id,email:user.email,full_name:user.full_name,role:user.role}});
  }
  if(pathname==="/api/v1/invitations/accept"&&request.method==="POST"){
    const ip=clientIp(request);
    if(!rateAllowed(ip))return sendJson(response,429,{error:"too_many_attempts"});
    const body=await readJson(request,16384);const inviteToken=String(body.invite_token??"");const password=String(body.password??"");
    if(inviteToken.length<32||inviteToken.length>128)return sendJson(response,400,{error:"invalid_invitation"});
    if(password.length<12||password.length>256)return sendJson(response,400,{error:"invalid_password"});
    const client=await pool.connect();
    try{
      await client.query("BEGIN");
      const invitation=await client.query("SELECT id,hospital_id,email,full_name,role FROM local_invitations WHERE token_hash=$1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now() FOR UPDATE",[hashToken(inviteToken)]);
      if(!invitation.rowCount){await client.query("ROLLBACK");return sendJson(response,400,{error:"invitation_invalid_or_expired"});}
      const item=invitation.rows[0];const passwordHash=await hashPassword(password);
      const created=await client.query("INSERT INTO app_users(hospital_id,email,full_name,role,password_hash) VALUES($1,$2,$3,$4,$5) RETURNING id,email,full_name,role,hospital_id",[item.hospital_id,item.email,item.full_name,item.role,passwordHash]);
      await client.query("UPDATE local_invitations SET accepted_at=now() WHERE id=$1",[item.id]);
      await client.query("INSERT INTO audit_events(hospital_id,actor_user_id,action,entity_type,entity_id,metadata) VALUES($1,$2,'invitation.accepted','invitation',$3,$4::jsonb)",[item.hospital_id,created.rows[0].id,item.id,JSON.stringify({role:item.role})]);
      await client.query("COMMIT");return sendJson(response,201,{user:created.rows[0]});
    }catch(error){
      await client.query("ROLLBACK");
      if(error.code==="23505")return sendJson(response,409,{error:"account_already_exists"});
      throw error;
    }finally{client.release();}
  }
  if(pathname==="/api/v1/auth/password-reset/complete"&&request.method==="POST"){
    const resetIp=clientIp(request);if(!rateAllowed(resetIp))return sendJson(response,429,{error:"too_many_attempts"});
    const body=await readJson(request,16384);const resetToken=String(body.reset_token??"");const newPassword=String(body.new_password??"");
    if(resetToken.length<32||resetToken.length>128||newPassword.length<12||newPassword.length>256)return sendJson(response,400,{error:"invalid_or_expired_reset"});
    const client=await pool.connect();
    try{
      await client.query("BEGIN");
      const found=await client.query("SELECT id,user_id,hospital_id FROM password_reset_tokens WHERE token_hash=$1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at>now() FOR UPDATE",[hashToken(resetToken,config.sessionSecret)]);
      if(!found.rowCount){await client.query("ROLLBACK");return sendJson(response,400,{error:"invalid_or_expired_reset"});}
      const item=found.rows[0];const passwordHash=await hashPassword(newPassword);
      await client.query("UPDATE app_users SET password_hash=$1,updated_at=now() WHERE id=$2 AND hospital_id=$3",[passwordHash,item.user_id,item.hospital_id]);
      await client.query("UPDATE auth_sessions SET revoked_at=now() WHERE user_id=$1 AND hospital_id=$2 AND revoked_at IS NULL",[item.user_id,item.hospital_id]);
      await client.query("UPDATE password_reset_tokens SET used_at=now() WHERE id=$1",[item.id]);
      await client.query("INSERT INTO audit_events(hospital_id,actor_user_id,action,entity_type,entity_id) VALUES($1,$2,'account.password_reset_completed','user',$3)",[item.hospital_id,item.user_id,item.user_id]);
      await client.query("COMMIT");return sendJson(response,200,{password_reset:true,sessions_revoked:true});
    }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
  }
  const token=bearerToken(request);const user=token?await repo.findSession(token):null;
  const resetRequest=pathname.match(/^\/api\/v1\/users\/([0-9a-f-]{36})\/password-reset$/i);
  if(resetRequest&&request.method==="POST"){
    if(!user)return sendJson(response,401,{error:"unauthorized"});
    if(!["hospital_admin","hr_manager"].includes(user.role))return sendJson(response,403,{error:"forbidden"});
    const targetId=resetRequest[1];const reset=await pool.connect();
    try{
      await reset.query("BEGIN");
      const target=await reset.query("SELECT id,role,is_active FROM app_users WHERE id=$1 AND hospital_id=$2 FOR UPDATE",[targetId,user.hospital_id]);
      if(!target.rowCount||!target.rows[0].is_active){await reset.query("ROLLBACK");return sendJson(response,404,{error:"user_not_found"});}
      if(user.role==="hr_manager"&&target.rows[0].role!=="staff_nurse"){await reset.query("ROLLBACK");return sendJson(response,403,{error:"forbidden"});}
      if(target.rows[0].role==="super_admin"){await reset.query("ROLLBACK");return sendJson(response,403,{error:"forbidden"});}
      await reset.query("UPDATE password_reset_tokens SET revoked_at=now() WHERE hospital_id=$1 AND user_id=$2 AND used_at IS NULL AND revoked_at IS NULL",[user.hospital_id,targetId]);
      const resetToken=newInvitationToken();const expiresAt=new Date(Date.now()+30*60*1000);
      await reset.query("INSERT INTO password_reset_tokens(hospital_id,user_id,token_hash,created_by,expires_at) VALUES($1,$2,$3,$4,$5)",[user.hospital_id,targetId,hashToken(resetToken,config.sessionSecret),user.id,expiresAt]);
      await reset.query("INSERT INTO audit_events(hospital_id,actor_user_id,action,entity_type,entity_id,metadata) VALUES($1,$2,'account.password_reset_issued','user',$3,$4::jsonb)",[user.hospital_id,user.id,targetId,JSON.stringify({target_role:target.rows[0].role})]);
      await reset.query("COMMIT");return sendJson(response,201,{reset_token:resetToken,expires_at:expiresAt.toISOString(),delivery:"copy_and_share_securely_within_hospital"});
    }catch(error){await reset.query("ROLLBACK");throw error;}finally{reset.release();}
  }
  if(pathname==="/api/v1/auth/change-password"&&request.method==="POST"){
    if(!user)return sendJson(response,401,{error:"unauthorized"});
    const body=await readJson(request,16384);const currentPassword=String(body.current_password??"");const newPassword=String(body.new_password??"");
    if(!currentPassword||newPassword.length<12||newPassword.length>256)return sendJson(response,400,{error:"invalid_password_policy"});
    const client=await pool.connect();
    try{
      await client.query("BEGIN");
      const existing=await client.query("SELECT password_hash FROM app_users WHERE id=$1 AND hospital_id=$2 AND is_active=true FOR UPDATE",[user.id,user.hospital_id]);
      if(!existing.rowCount||!(await verifyPassword(currentPassword,existing.rows[0].password_hash))){await client.query("ROLLBACK");return sendJson(response,401,{error:"current_password_incorrect"});}
      const passwordHash=await hashPassword(newPassword);
      await client.query("UPDATE app_users SET password_hash=$1,updated_at=now() WHERE id=$2 AND hospital_id=$3",[passwordHash,user.id,user.hospital_id]);
      await client.query("UPDATE auth_sessions SET revoked_at=now() WHERE user_id=$1 AND hospital_id=$2 AND token_hash<>$3 AND revoked_at IS NULL",[user.id,user.hospital_id,hashToken(token,config.sessionSecret)]);
      await client.query("INSERT INTO audit_events(hospital_id,actor_user_id,action,entity_type,entity_id) VALUES($1,$2,'account.password_changed','user',$3)",[user.hospital_id,user.id,user.id]);
      await client.query("COMMIT");return sendJson(response,200,{password_changed:true,other_sessions_revoked:true});
    }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
  }
  if(pathname==="/api/v1/auth/me"&&request.method==="GET")return user?sendJson(response,200,{user}):sendJson(response,401,{error:"unauthorized"});
  if(pathname==="/api/v1/auth/logout"&&request.method==="POST"){if(token)await repo.revokeSession(token);return sendJson(response,200,{signed_out:true});}
  if(pathname==="/api/v1/hospital"&&request.method==="GET"){
    if(!user)return sendJson(response,401,{error:"unauthorized"});
    const r=await pool.query("SELECT id,hospital_code,name FROM hospitals WHERE id=$1",[user.hospital_id]);
    return sendJson(response,200,{data:r.rows[0]??null});
  }
  const hrHandled=await handleHrRoute({request,response,user,pool,pathname});
  if(hrHandled)return;
  const handled=await handleClinicalRoute({request,response,user,pool,pathname});
  if(handled)return;
  return sendJson(response,404,{error:"not_found"});
}
export function createNurSyncServer({pool,config,readiness}={}){
  const repo=pool?createRepository(pool,config?.sessionSecret):null;
  const server=createHttpServer((request,response)=>{
    handleRequest(request,response,{pool,repo,config,readiness}).catch(error=>{
      const databaseErrors={"23505":[409,"conflict"],"23503":[400,"invalid_reference"],"23514":[400,"constraint_violation"],"23502":[400,"missing_required_field"]};
      const mapped=databaseErrors[error.code];
      const status=Number.isInteger(error.status)?error.status:(mapped?.[0]??500);
      const publicCode=Number.isInteger(error.status)?(error.code??"request_failed"):(mapped?.[1]??(status===500?"internal_error":"request_failed"));
      if(status>=500)process.stderr.write("NurSync request failed ["+status+"] "+publicCode+"\n");
      if(!response.headersSent)sendJson(response,status,{error:publicCode});
      else response.destroy();
    });
  });
  server.requestTimeout=30000;server.headersTimeout=15000;server.keepAliveTimeout=5000;
  return server;
}
if(import.meta.url===new URL(process.argv[1]??"","file:").href){
  const config=loadConfig();const pool=createPool(config.databaseUrl);
  const server=createNurSyncServer({pool,config});
  server.listen(config.port,config.host,()=>process.stdout.write("NurSync server listening on "+config.host+":"+config.port+"\n"));
  const shutdown=()=>server.close(async()=>{await pool.end();process.exit(0);});
  process.on("SIGTERM",shutdown);process.on("SIGINT",shutdown);
}
