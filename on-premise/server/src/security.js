import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash, createHmac } from "node:crypto";
import { promisify } from "node:util";
const scrypt = promisify(scryptCallback);

export function hashToken(token, secret) { return secret ? createHmac("sha256", secret).update(token).digest("hex") : createHash("sha256").update(token).digest("hex"); }
export function signSessionToken(secret, token) {
  return createHmac("sha256", secret).update(token).digest("hex");
}
export function verifySessionToken(secret, token, signature) {
  const expected = Buffer.from(signSessionToken(secret, token), "hex");
  let supplied;
  try { supplied = Buffer.from(signature ?? "", "hex"); } catch { return false; }
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}
export async function hashPassword(password) {
  if (typeof password !== "string" || password.length < 12 || password.length > 256) throw new Error("Password must be 12–256 characters");
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return "scrypt$16384$8$1$" + salt.toString("hex") + "$" + Buffer.from(derived).toString("hex");
}
export async function verifyPassword(password, encoded) {
  const parts = String(encoded ?? "").split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt" || parts[1] !== "16384" || parts[2] !== "8" || parts[3] !== "1") return false;
  try {
    const actual = Buffer.from(await scrypt(password, Buffer.from(parts[4], "hex"), 64, { N: 16384, r: 8, p: 1 }));
    const expected = Buffer.from(parts[5], "hex");
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch { return false; }
}
export function newSessionToken() { return randomBytes(32).toString("base64url"); }
export function newInvitationToken() { return randomBytes(32).toString("base64url"); }
