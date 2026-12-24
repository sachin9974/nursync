export function loadConfig(env = process.env) {
  const port = Number(env.NURSYNC_PORT ?? 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("NURSYNC_PORT must be a valid TCP port");
  const required = ["DATABASE_URL", "NURSYNC_SESSION_SECRET"];
  for (const key of required) if (!env[key]) throw new Error(key + " is required");
  if (Buffer.byteLength(env.NURSYNC_SESSION_SECRET, "utf8") < 32) throw new Error("NURSYNC_SESSION_SECRET must contain at least 32 bytes");
  return Object.freeze({
    host: env.NURSYNC_BIND_HOST ?? "127.0.0.1",
    port,
    databaseUrl: env.DATABASE_URL,
    sessionSecret: env.NURSYNC_SESSION_SECRET,
    sessionHours: Number(env.NURSYNC_SESSION_HOURS ?? 12),
    bootstrapHospitalCode: env.NURSYNC_HOSPITAL_CODE ?? "LOCAL",
    bootstrapHospitalName: env.NURSYNC_HOSPITAL_NAME ?? "Local Hospital"
  });
}
