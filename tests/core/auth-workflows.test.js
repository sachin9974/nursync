import test from "node:test";
import assert from "node:assert/strict";
import { createAuthWorkflows, APPROVED_NURSYNC_ROLES } from "../../js/application/use-cases/auth-workflows.js";

function setup({ session = { user: { id: "user-1" } }, profile = {
  id: "user-1", full_name: "Test User", role: "hr_manager",
  hospital_id: "hospital-1", is_active: true
} } = {}) {
  const calls = [];
  const repository = {
    signUp: async (email, password, options) => { calls.push(["signup", email, password, options]); return { user: { id: "user-1" } }; },
    signInWithPassword: async (email, password) => { calls.push(["login", email, password]); return { user: { id: "user-1" } }; },
    signOut: async () => { calls.push(["logout"]); },
    readSession: async () => session,
    readProfileByUserId: async id => { calls.push(["profile", id]); return profile; }
  };
  return { auth: createAuthWorkflows({ repository }), calls };
}

test("authentication workflows trim email and delegate sign-in and sign-out", async () => {
  const { auth, calls } = setup();
  assert.deepEqual(await auth.signUp(" user@example.com ", "password123", { redirect: "/confirm" }), { user: { id: "user-1" } });
  assert.deepEqual(await auth.login(" user@example.com ", "password"), { user: { id: "user-1" } });
  await auth.logout();
  assert.deepEqual(calls, [
    ["signup", "user@example.com", "password123", { redirect: "/confirm" }],
    ["login", "user@example.com", "password"],
    ["logout"]
  ]);
});

test("profile validation accepts all eight approved roles with required tenant context", async () => {
  assert.equal(APPROVED_NURSYNC_ROLES.length, 8);
  for (const role of APPROVED_NURSYNC_ROLES) {
    const { auth } = setup({ profile: {
      id: "user-1", role, hospital_id: role === "super_admin" ? null : "hospital-1", is_active: true
    } });
    assert.equal((await auth.getProfile()).role, role);
  }
});

test("profile validation rejects missing sessions and malformed authenticated identities", async () => {
  const { auth } = setup({ session: null });
  await assert.rejects(auth.getProfile(), /NO_ACTIVE_SESSION/);
  await assert.rejects(auth.getProfile({ user: {} }), /INVALID_AUTH_SESSION/);
});

test("profile validation fails closed for missing, mismatched, inactive, and unknown profiles", async () => {
  for (const profile of [
    null,
    { id: "other-user", role: "hr_manager", hospital_id: "hospital-1", is_active: true },
    { id: "user-1", role: "hr_manager", hospital_id: "hospital-1", is_active: false },
    { id: "user-1", role: "quality_manager", hospital_id: "hospital-1", is_active: true },
    { id: "user-1", role: "staff_nurse", hospital_id: null, is_active: true }
  ]) {
    const { auth } = setup({ profile });
    await assert.rejects(auth.getProfile(), profile === null ? /PROFILE_NOT_FOUND/ :
      profile.id !== "user-1" ? /PROFILE_USER_MISMATCH/ :
      profile.is_active !== true ? /ACCOUNT_INACTIVE/ :
      profile.role === "quality_manager" ? /INVALID_USER_ROLE/ : /HOSPITAL_NOT_ASSIGNED/);
  }
});

test("sign-up validates input before calling the repository", async () => {
  const { auth, calls } = setup();
  await assert.rejects(auth.signUp("", "password123"), /Email is required/);
  await assert.rejects(auth.signUp("user@example.com", "short"), /at least 8 characters/);
  assert.equal(calls.length, 0);
});

test("workflow factory requires complete repository dependencies", () => {
  assert.throws(() => createAuthWorkflows(), TypeError);
  assert.throws(() => createAuthWorkflows({ repository: {} }), /signInWithPassword/);
  const { auth } = setup();
  assert.equal(Object.isFrozen(auth), true);
});
