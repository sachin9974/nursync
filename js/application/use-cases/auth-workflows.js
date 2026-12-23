/**
 * Authentication use cases and authenticated-profile validation.
 * Persistence is injected so these rules can be tested without a live session.
 */
export const APPROVED_NURSYNC_ROLES = Object.freeze([
  "super_admin",
  "hospital_admin",
  "hr_manager",
  "nursing_superintendent",
  "deputy_superintendent",
  "assistant_nursing_superintendent",
  "ward_incharge",
  "staff_nurse"
]);

export function createAuthWorkflows({ repository } = {}) {
  if (!repository || typeof repository !== "object") {
    throw new TypeError("An authentication repository is required.");
  }
  for (const method of ["signUp", "signInWithPassword", "signOut", "readSession", "readProfileByUserId"]) {
    if (typeof repository[method] !== "function") {
      throw new TypeError("Authentication repository is missing " + method + ".");
    }
  }

  async function signUp(email, password, options = {}) {
    if (typeof email !== "string" || !email.trim()) throw new TypeError("Email is required.");
    if (typeof password !== "string" || password.length < 8) throw new TypeError("Password must contain at least 8 characters.");
    if (!options || typeof options !== "object" || Array.isArray(options)) throw new TypeError("Sign-up options must be an object.");
    return repository.signUp(email.trim(), password, options);
  }

  async function login(email, password) {
    if (typeof email !== "string" || !email.trim()) throw new TypeError("Email is required.");
    if (typeof password !== "string" || !password) throw new TypeError("Password is required.");
    return repository.signInWithPassword(email.trim(), password);
  }

  async function logout() {
    return repository.signOut();
  }

  async function getSession() {
    return repository.readSession();
  }

  async function getProfile(sessionOverride) {
    const session = sessionOverride === undefined ? await getSession() : sessionOverride;
    if (!session) throw new Error("NO_ACTIVE_SESSION");

    const userId = session.user?.id;
    if (!userId) throw new Error("INVALID_AUTH_SESSION");

    const profile = await repository.readProfileByUserId(userId);
    if (!profile) throw new Error("PROFILE_NOT_FOUND");
    if (profile.id !== userId) throw new Error("PROFILE_USER_MISMATCH");
    if (profile.is_active !== true) throw new Error("ACCOUNT_INACTIVE");
    if (!APPROVED_NURSYNC_ROLES.includes(profile.role)) throw new Error("INVALID_USER_ROLE");
    if (profile.role !== "super_admin" && !profile.hospital_id) {
      throw new Error("HOSPITAL_NOT_ASSIGNED");
    }
    return profile;
  }

  return Object.freeze({ signUp, login, logout, getSession, getProfile });
}
