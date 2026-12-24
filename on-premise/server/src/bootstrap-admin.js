import { loadConfig } from "./config.js";
import { createPool } from "./db.js";
import { hashPassword } from "./security.js";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

const config = loadConfig();
const email = process.env.NURSYNC_ADMIN_EMAIL?.trim().toLowerCase();
const name = process.env.NURSYNC_ADMIN_NAME?.trim();
if (!email || !name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  throw new Error("Set NURSYNC_ADMIN_EMAIL and NURSYNC_ADMIN_NAME before bootstrap");
}
const rl = createInterface({ input: stdin, output: stdout });
try {
  const password = await rl.question("Create initial Hospital Admin password (12+ chars): ");
  const confirmation = await rl.question("Confirm password: ");
  if (password !== confirmation) throw new Error("Passwords do not match");
  const passwordHash = await hashPassword(password);
  const pool = createPool(config.databaseUrl);
  try {
    await pool.query("BEGIN");
    const hospital = await pool.query(
      "INSERT INTO hospitals(hospital_code,name) VALUES($1,$2) ON CONFLICT(hospital_code) DO UPDATE SET name=EXCLUDED.name RETURNING id",
      [config.bootstrapHospitalCode, config.bootstrapHospitalName]
    );
    const existing = await pool.query("SELECT id FROM app_users WHERE hospital_id=$1 AND role='hospital_admin' LIMIT 1", [hospital.rows[0].id]);
    if (existing.rowCount) throw new Error("A Hospital Admin already exists. Use the approved account recovery procedure.");
    await pool.query(
      "INSERT INTO app_users(hospital_id,email,full_name,role,password_hash) VALUES($1,$2,$3,'hospital_admin',$4)",
      [hospital.rows[0].id, email, name, passwordHash]
    );
    await pool.query("COMMIT");
    stdout.write("Initial Hospital Admin created. Store credentials securely and remove bootstrap environment variables.\n");
  } catch (error) {
    await pool.query("ROLLBACK");
    throw error;
  } finally { await pool.end(); }
} finally { rl.close(); }
