import { hashToken } from "./security.js";
export function createRepository(pool, sessionSecret) {
  return {
    async authenticate(email, passwordVerifier) {
      const result = await pool.query(
        "SELECT id,hospital_id,email,full_name,role,password_hash,is_active FROM app_users WHERE lower(email)=lower($1) LIMIT 2",
        [email]
      );
      if (result.rowCount !== 1 || !result.rows[0].is_active) return null;
      const user = result.rows[0];
      if (!(await passwordVerifier(user.password_hash))) return null;
      return user;
    },
    async createSession(user, token, expiresAt) {
      await pool.query(
        "INSERT INTO auth_sessions(user_id,hospital_id,token_hash,expires_at) VALUES($1,$2,$3,$4)",
        [user.id,user.hospital_id,hashToken(token,sessionSecret),expiresAt]
      );
    },
    async findSession(token) {
      const result = await pool.query(
        `SELECT u.id,u.hospital_id,u.email,u.full_name,u.role
         FROM auth_sessions s JOIN app_users u ON u.id=s.user_id AND u.hospital_id=s.hospital_id
         WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND u.is_active=true`,
        [hashToken(token,sessionSecret)]
      );
      return result.rows[0] ?? null;
    },
    async revokeSession(token) {
      await pool.query("UPDATE auth_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL", [hashToken(token,sessionSecret)]);
    }
  };
}
