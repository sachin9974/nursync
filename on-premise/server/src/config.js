export function loadConfig(env=process.env){
  const port=Number(env.NURSYNC_PORT??8080);
  if(!Number.isInteger(port)||port<1||port>65535)throw new Error("NURSYNC_PORT must be a valid TCP port");
  for(const key of ["DATABASE_URL","NURSYNC_SESSION_SECRET"])if(!env[key])throw new Error(key+" is required");
  if(Buffer.byteLength(env.NURSYNC_SESSION_SECRET,"utf8")<32)throw new Error("NURSYNC_SESSION_SECRET must contain at least 32 bytes");
  const sessionHours=Number(env.NURSYNC_SESSION_HOURS??12);
  if(!Number.isFinite(sessionHours)||sessionHours<1||sessionHours>24)throw new Error("NURSYNC_SESSION_HOURS must be between 1 and 24");
  const hospitalCode=env.NURSYNC_HOSPITAL_CODE??"LOCAL";
  if(!/^[A-Z0-9_-]{2,24}$/.test(hospitalCode))throw new Error("NURSYNC_HOSPITAL_CODE must be 2-24 uppercase letters, numbers, dash or underscore");
  return Object.freeze({host:env.NURSYNC_BIND_HOST??"127.0.0.1",port,databaseUrl:env.DATABASE_URL,sessionSecret:env.NURSYNC_SESSION_SECRET,sessionHours,bootstrapHospitalCode:hospitalCode,bootstrapHospitalName:env.NURSYNC_HOSPITAL_NAME??"Local Hospital"});
}
