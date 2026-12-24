import test from "node:test";
import assert from "node:assert/strict";
import { createTenantInvitationService } from "../assets/js/modules/tenant-invitations.js";

function invitationFixture({
  actor = { id: "ha-1", scope: "tenant", role: "hospital_admin", hospitalId: "h-1" },
  identity = { authenticated: true, subject: "u-new", emailVerified: true, verifiedEmail: "nurse@example.org" },
  tenant = { id: "h-1", status: "active", onboardingEmail: "admin@example.org" },
  memberships = [],
  emailMemberships = [],
  now = 1000
} = {}) {
  const invitations = new Map();
  const requests = new Map();
  const members = [...memberships];
  const byEmail = [...emailMemberships];
  const audits = [];
  const tokens = new Map();
  let tokenNumber = 0;
  let idNumber = 0;
  let currentActor = actor;
  let currentIdentity = identity;
  let currentTime = now;
  let auditFailure = false;
  let transactionQueue = Promise.resolve();
  const service = createTenantInvitationService({
    invitationRepository: {
      getByDigest: async digest => [...invitations.values()].find(item => item.tokenDigest === digest) ?? null,
      lockByDigest: async digest => [...invitations.values()].find(item => item.tokenDigest === digest) ?? null,
      getById: async id => invitations.get(id) ?? null,
      lockById: async id => invitations.get(id) ?? null,
      findPendingByEmail: async (hospitalId, email) => [...invitations.values()].filter(item => item.hospitalId === hospitalId && item.email === email && item.status === "pending"),
      create: async item => {
        if (invitations.has(item.id)) throw new Error("duplicate invitation id");
        invitations.set(item.id, item);
      },
      save: async item => invitations.set(item.id, item)
    },
    supervisorRequestRepository: {
      getById: async id => requests.get(id) ?? null,
      lockById: async id => requests.get(id) ?? null,
      findPendingByEmail: async (hospitalId, email) => [...requests.values()].filter(item => item.hospitalId === hospitalId && item.email === email && item.status === "pending_approval"),
      create: async item => requests.set(item.id, item),
      save: async item => requests.set(item.id, item)
    },
    membershipRepository: {
      listByIdentity: async id => members.filter(item => item.identityId === id),
      listByVerifiedEmail: async email => byEmail.filter(item => item.verifiedEmail === email),
      create: async item => {
        if (members.some(existing => existing.identityId === item.identityId) ||
            byEmail.some(existing => existing.verifiedEmail === item.verifiedEmail)) {
          throw new Error("unique identity/email membership constraint");
        }
        members.push(item);
        byEmail.push(item);
      }
    },
    tenantRepository: { lockById: async id => id === tenant.id ? tenant : null },
    actorProvider: { getAuthenticatedActor: async () => currentActor },
    identityProvider: { getAuthenticatedIdentity: async () => currentIdentity },
    tokenProvider: {
      issue: async () => {
        tokenNumber += 1;
        const token = "opaque-token-" + tokenNumber;
        const digest = "digest-" + tokenNumber;
        tokens.set(token, digest);
        return { id: "invite-" + tokenNumber, token, digest };
      },
      digest: async token => tokens.get(token) ?? null
    },
    idProvider: { createId: () => "request-" + (++idNumber) },
    clock: { now: () => currentTime },
    audit: { record: async item => {
      if (auditFailure) throw new Error("audit unavailable");
      audits.push(item);
    } },
    unitOfWork: {
      run: async work => {
        let release;
        const previous = transactionQueue;
        transactionQueue = new Promise(resolve => { release = resolve; });
        await previous;
        const invitationSnapshot = new Map(invitations);
        const requestSnapshot = new Map(requests);
        const memberSnapshot = [...members];
        const emailSnapshot = [...byEmail];
        const auditLength = audits.length;
        try { return await work(); }
        catch (error) {
          invitations.clear();
          for (const [key, value] of invitationSnapshot) invitations.set(key, value);
          requests.clear();
          for (const [key, value] of requestSnapshot) requests.set(key, value);
          members.splice(0, members.length, ...memberSnapshot);
          byEmail.splice(0, byEmail.length, ...emailSnapshot);
          audits.length = auditLength;
          throw error;
        } finally { release(); }
      }
    }
  });
  return {
    service, invitations, requests, members, byEmail, audits,
    setActor: value => { currentActor = value; },
    setIdentity: value => { currentIdentity = value; },
    setTime: value => { currentTime = value; },
    failAudit: value => { auditFailure = value; }
  };
}

test("platform operator can invite Hospital Admin only with exact capability; hospital Super Admin cannot", async () => {
  const f = invitationFixture({ actor: {
    id: "operator-1", scope: "platform", kind: "platform_operator",
    capabilities: ["tenant.invitation.hospital_admin.create"]
  } });
  const created = await f.service.createInvitation({ hospitalId: "h-1", email: "admin@example.org", role: "hospital_admin" });
  assert.equal(created.invitation.role, "hospital_admin");
  assert.equal(created.invitation.hospitalId, "h-1");
  assert.equal(Object.hasOwn(created.invitation, "token"), false);
  assert.equal(JSON.stringify(f.audits).includes(created.token), false);
  f.setActor({ id: "super-1", scope: "tenant", role: "super_admin", hospitalId: "h-1" });
  await assert.rejects(() => f.service.createInvitation({ hospitalId: "h-1", email: "x@example.org", role: "hospital_admin" }), /Permission denied/);
});

test("Hospital Admin, Nursing Superintendent and HR Manager can invite only their delegated roles", async () => {
  const f = invitationFixture();
  const ns = await f.service.createInvitation({ hospitalId: "h-1", email: "ns@example.org", role: "nursing_superintendent" });
  assert.equal(ns.invitation.role, "nursing_superintendent");
  await assert.rejects(() => f.service.createInvitation({ hospitalId: "h-2", email: "ns2@example.org", role: "nursing_superintendent" }), /Permission denied/);
  await assert.rejects(() => f.service.createInvitation({ hospitalId: "h-1", email: "sup@example.org", role: "nursing_supervisor" }), /designated approval workflow/);
  f.setActor({ id: "ns-1", scope: "tenant", role: "nursing_superintendent", hospitalId: "h-1" });
  const deputy = await f.service.createInvitation({ hospitalId: "h-1", email: "deputy@example.org", role: "deputy_superintendent" });
  const ward = await f.service.createInvitation({ hospitalId: "h-1", email: "ward@example.org", role: "ward_incharge" });
  assert.equal(deputy.invitation.role, "deputy_superintendent");
  assert.equal(ward.invitation.role, "ward_incharge");
  f.setActor({ id: "hr-1", scope: "tenant", role: "hr_manager", hospitalId: "h-1" });
  const nurse = await f.service.createInvitation({ hospitalId: "h-1", email: "staff@example.org", role: "staff_nurse" });
  assert.equal(nurse.invitation.role, "staff_nurse");
  await assert.rejects(() => f.service.createInvitation({ hospitalId: "h-1", email: "admin2@example.org", role: "hospital_admin" }), /Permission denied/);
});

test("Nursing Supervisor request is initiated by Nursing Superintendent and approved/rejected by Hospital Admin", async () => {
  const f = invitationFixture({ actor: { id: "ns-1", scope: "tenant", role: "nursing_superintendent", hospitalId: "h-1" } });
  const request = await f.service.requestNursingSupervisor({ hospitalId: "h-1", email: "supervisor@example.org", reason: "Ward coverage" });
  assert.equal(request.status, "pending_approval");
  await assert.rejects(() => f.service.reviewNursingSupervisorRequest({ requestId: request.id, decision: "approve", reason: "approved" }), /Permission denied/);
  f.setActor({ id: "ha-1", scope: "tenant", role: "hospital_admin", hospitalId: "h-1" });
  const approved = await f.service.reviewNursingSupervisorRequest({ requestId: request.id, decision: "approve", reason: "Coverage verified" });
  assert.equal(approved.request.status, "approved");
  assert.equal(approved.invitation.role, "nursing_supervisor");
  assert.equal(approved.invitation.status, "pending");
  assert.ok(approved.token);
  await assert.rejects(() => f.service.reviewNursingSupervisorRequest({ requestId: request.id, decision: "reject", reason: "duplicate" }), /already reviewed/);
});

test("supervisor rejection records the reason and does not create an invitation", async () => {
  const f = invitationFixture({ actor: { id: "ns-1", scope: "tenant", role: "nursing_superintendent", hospitalId: "h-1" } });
  const request = await f.service.requestNursingSupervisor({ hospitalId: "h-1", email: "supervisor@example.org", reason: "Need coverage" });
  f.setActor({ id: "ha-1", scope: "tenant", role: "hospital_admin", hospitalId: "h-1" });
  const result = await f.service.reviewNursingSupervisorRequest({ requestId: request.id, decision: "reject", reason: "Staffing plan not approved" });
  assert.equal(result.request.status, "rejected");
  assert.equal(result.invitation, null);
  assert.equal(f.invitations.size, 0);
});

test("invitation acceptance requires verified matching email and creates exactly the invited role in one hospital", async () => {
  const f = invitationFixture({ actor: { id: "hr-1", scope: "tenant", role: "hr_manager", hospitalId: "h-1" } });
  const created = await f.service.createInvitation({ hospitalId: "h-1", email: "Nurse@Example.org", role: "staff_nurse" });
  const accepted = await f.service.acceptInvitation({ token: created.token });
  assert.equal(accepted.membership.hospitalId, "h-1");
  assert.deepEqual(accepted.membership.roles, ["staff_nurse"]);
  assert.equal(accepted.membership.identityId, "u-new");
  assert.equal(accepted.invitation.status, "accepted");
  assert.equal(f.members.length, 1);
  await assert.rejects(() => f.service.acceptInvitation({ token: created.token }), /invalid, malformed, revoked, or already used/);
});

test("acceptance rejects unverified or mismatched email and expired invitations", async () => {
  const f = invitationFixture({ actor: { id: "hr-1", scope: "tenant", role: "hr_manager", hospitalId: "h-1" } });
  const created = await f.service.createInvitation({ hospitalId: "h-1", email: "nurse@example.org", role: "staff_nurse" });
  f.setIdentity({ authenticated: true, subject: "u-new", emailVerified: false, verifiedEmail: "nurse@example.org" });
  await assert.rejects(() => f.service.acceptInvitation({ token: created.token }), /Permission denied/);
  f.setIdentity({ authenticated: true, subject: "u-new", emailVerified: true, verifiedEmail: "other@example.org" });
  await assert.rejects(() => f.service.acceptInvitation({ token: created.token }), /Permission denied/);
  f.setIdentity({ authenticated: true, subject: "u-new", emailVerified: true, verifiedEmail: "nurse@example.org" });
  f.setTime(1000 + 7 * 24 * 60 * 60 * 1000);
  await assert.rejects(() => f.service.acceptInvitation({ token: created.token }), /expired/);
});

test("one identity or one verified email cannot accept another hospital invitation, even if prior membership is revoked", async () => {
  const f = invitationFixture({
    actor: { id: "hr-1", scope: "tenant", role: "hr_manager", hospitalId: "h-1" },
    memberships: [{ identityId: "u-new", hospitalId: "h-old", status: "revoked" }]
  });
  const created = await f.service.createInvitation({ hospitalId: "h-1", email: "nurse@example.org", role: "staff_nurse" });
  await assert.rejects(() => f.service.acceptInvitation({ token: created.token }), /already linked to a hospital/);
  const g = invitationFixture({
    actor: { id: "hr-1", scope: "tenant", role: "hr_manager", hospitalId: "h-1" },
    emailMemberships: [{ identityId: "other-id", hospitalId: "h-old", verifiedEmail: "nurse@example.org", status: "revoked" }]
  });
  const other = await g.service.createInvitation({ hospitalId: "h-1", email: "nurse@example.org", role: "staff_nurse" });
  await assert.rejects(() => g.service.acceptInvitation({ token: other.token }), /already linked to a hospital/);
});

test("invitation cannot be accepted for inactive tenant and invalid tokens fail closed", async () => {
  const f = invitationFixture({ tenant: { id: "h-1", status: "suspended" } });
  await assert.rejects(() => f.service.createInvitation({ hospitalId: "h-1", email: "nurse@example.org", role: "staff_nurse" }), /Permission denied/);
  await assert.rejects(() => f.service.acceptInvitation({ token: "forged-token" }), /invalid/);
});

test("revocation is tenant and role scoped, reasoned, and audited", async () => {
  const f = invitationFixture();
  const created = await f.service.createInvitation({ hospitalId: "h-1", email: "ns@example.org", role: "nursing_superintendent" });
  f.setActor({ id: "ns-1", scope: "tenant", role: "nursing_superintendent", hospitalId: "h-1" });
  await assert.rejects(() => f.service.revokeInvitation({ invitationId: created.invitation.id, reason: "cancel" }), /Permission denied/);
  f.setActor({ id: "ha-1", scope: "tenant", role: "hospital_admin", hospitalId: "h-1" });
  const revoked = await f.service.revokeInvitation({ invitationId: created.invitation.id, reason: "Wrong recipient" });
  assert.equal(revoked.status, "revoked");
  assert.equal(f.audits.at(-1).action, "tenant.invitation.revoked");
});

test("audit failure rolls back invitation creation and acceptance", async () => {
  const f = invitationFixture({ actor: { id: "hr-1", scope: "tenant", role: "hr_manager", hospitalId: "h-1" } });
  f.failAudit(true);
  await assert.rejects(() => f.service.createInvitation({ hospitalId: "h-1", email: "nurse@example.org", role: "staff_nurse" }), /audit unavailable/);
  assert.equal(f.invitations.size, 0);
  f.failAudit(false);
  const created = await f.service.createInvitation({ hospitalId: "h-1", email: "nurse@example.org", role: "staff_nurse" });
  f.failAudit(true);
  await assert.rejects(() => f.service.acceptInvitation({ token: created.token }), /audit unavailable/);
  assert.equal(f.members.length, 0);
  assert.equal(f.invitations.get(created.invitation.id).status, "pending");
});

test("concurrent acceptance replay creates at most one membership", async () => {
  const f = invitationFixture({ actor: { id: "hr-1", scope: "tenant", role: "hr_manager", hospitalId: "h-1" } });
  const created = await f.service.createInvitation({ hospitalId: "h-1", email: "nurse@example.org", role: "staff_nurse" });
  const outcomes = await Promise.allSettled([f.service.acceptInvitation({ token: created.token }), f.service.acceptInvitation({ token: created.token })]);
  assert.equal(outcomes.filter(item => item.status === "fulfilled").length, 1);
  assert.equal(outcomes.filter(item => item.status === "rejected").length, 1);
  assert.equal(f.members.length, 1);
});
test("Hospital Admin cannot review a Nursing Supervisor request from another hospital", async () => {
  const f = invitationFixture({ actor: { id: "ns-1", scope: "tenant", role: "nursing_superintendent", hospitalId: "h-1" } });
  const request = await f.service.requestNursingSupervisor({ hospitalId: "h-1", email: "supervisor@example.org", reason: "Coverage" });
  f.setActor({ id: "ha-2", scope: "tenant", role: "hospital_admin", hospitalId: "h-2" });
  await assert.rejects(() => f.service.reviewNursingSupervisorRequest({ requestId: request.id, decision: "approve", reason: "Review" }), /Permission denied/);
  assert.equal(f.requests.get(request.id).status, "pending_approval");
});
test("revoked invitation cannot be accepted", async () => {
  const f = invitationFixture({ actor: { id: "hr-1", scope: "tenant", role: "hr_manager", hospitalId: "h-1" } });
  const created = await f.service.createInvitation({ hospitalId: "h-1", email: "nurse@example.org", role: "staff_nurse" });
  const revoked = await f.service.revokeInvitation({ invitationId: created.invitation.id, reason: "Withdrawn" });
  assert.equal(revoked.status, "revoked");
  await assert.rejects(() => f.service.acceptInvitation({ token: created.token }), /invalid, malformed, revoked, or already used/);
});

test("duplicate pending invitations and supervisor requests are rejected", async () => {
  const f = invitationFixture();
  await f.service.createInvitation({ hospitalId: "h-1", email: "ns@example.org", role: "nursing_superintendent" });
  await assert.rejects(() => f.service.createInvitation({ hospitalId: "h-1", email: "NS@example.org", role: "nursing_superintendent" }), /pending invitation already exists/);
  f.setActor({ id: "ns-1", scope: "tenant", role: "nursing_superintendent", hospitalId: "h-1" });
  await f.service.requestNursingSupervisor({ hospitalId: "h-1", email: "sup@example.org", reason: "Coverage" });
  await assert.rejects(() => f.service.requestNursingSupervisor({ hospitalId: "h-1", email: "SUP@example.org", reason: "Coverage" }), /request already exists/);
});

test("platform can invite Hospital Admin before activation and acceptance preserves onboarding boundary", async () => {
  const f = invitationFixture({
    actor: { id: "operator-1", scope: "platform", kind: "platform_operator", capabilities: ["tenant.invitation.hospital_admin.create"] },
    identity: { authenticated: true, subject: "ha-new", emailVerified: true, verifiedEmail: "admin@example.org" },
    tenant: { id: "h-1", status: "draft", onboardingEmail: "admin@example.org" }
  });
  const created = await f.service.createInvitation({ hospitalId: "h-1", email: "admin@example.org", role: "hospital_admin" });
  const accepted = await f.service.acceptInvitation({ token: created.token });
  assert.equal(accepted.membership.roles[0], "hospital_admin");
  assert.equal(accepted.membership.hospitalId, "h-1");
});

test("initial Hospital Admin invitation must match the registered hospital onboarding contact", async () => {
  const f = invitationFixture({ actor: { id: "operator-1", scope: "platform", kind: "platform_operator", capabilities: ["tenant.invitation.hospital_admin.create"] } });
  await assert.rejects(() => f.service.createInvitation({ hospitalId: "h-1", email: "unrelated@example.org", role: "hospital_admin" }), /Permission denied/);
  assert.equal(f.invitations.size, 0);
});
