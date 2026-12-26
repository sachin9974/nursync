import {readFile,readdir} from "node:fs/promises";
import {dirname,join} from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {loadConfig} from "./config.js";
import {createPool} from "./db.js";
const root=dirname(fileURLToPath(import.meta.url));
const config=loadConfig();
const pool=createPool(process.env.MIGRATION_DATABASE_URL??config.databaseUrl);
const lockClient=await pool.connect();
try{
  await lockClient.query("SELECT pg_advisory_lock(741293820154::bigint)");
  try{
  await pool.query("DO $body$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nursync_app') THEN CREATE ROLE nursync_app NOLOGIN; END IF; END $body$");
  await pool.query("CREATE TABLE IF NOT EXISTS schema_migrations(filename text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())");
  const files=(await readdir(join(root,"../migrations"))).filter(x=>x.endsWith(".sql")).sort();
  for(const filename of files){
    const sql=await readFile(join(root,"../migrations",filename),"utf8");
    const checksum=createHash("sha256").update(sql).digest("hex");
    const prior=await pool.query("SELECT checksum FROM schema_migrations WHERE filename=$1",[filename]);
    if(prior.rowCount){if(prior.rows[0].checksum!==checksum)throw new Error("Applied migration was modified: "+filename);continue;}
    const client=await pool.connect();
    try{
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations(filename,checksum) VALUES($1,$2)",[filename,checksum]);
      await client.query("COMMIT");
      process.stdout.write("Applied "+filename+"\n");
    }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
  }
  await pool.query("REVOKE ALL ON SCHEMA public FROM PUBLIC");
  await pool.query("GRANT USAGE ON SCHEMA public TO nursync_app");
  await pool.query("REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC");
  await pool.query("GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO nursync_app");
  await pool.query("GRANT USAGE,SELECT,UPDATE ON ALL SEQUENCES IN SCHEMA public TO nursync_app");
  await pool.query("REVOKE INSERT,UPDATE,DELETE ON schema_migrations FROM nursync_app");
  await pool.query("REVOKE UPDATE,DELETE ON audit_events FROM nursync_app");
  await pool.query("ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO nursync_app");
  await pool.query("ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE,SELECT,UPDATE ON SEQUENCES TO nursync_app");
  }finally{await lockClient.query("SELECT pg_advisory_unlock(741293820154::bigint)");}
}finally{lockClient.release();await pool.end();}
