import { AuthorizationError, DomainError } from "../core/errors.js";
import { ROLES } from "../security/policy.js";

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const REQUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function requiredText(value, field) {
  if (typeof value !== "string" || !value.trim()) {
    throw new DomainError("VALIDATION_ERROR", field + " is required");
  }
  return value.trim();
}
function normalizeEmail(value) {
  const email = requiredText(value, "email").toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) {
    throw new DomainError("EMAIL_INVALID", "A valid email address is required");
  }
  return email;
}

export function createTenantInvitationService({
  invitationRepository,
  supervisorRequestRepository,
  membershipRepository,
  tenantRepository,
  actorProvider,
  identityProvider,
  tokenProvider,
  idProvider,
  clock,
  audit,
  unitOfWork
}) {
  const required = [
    invitationRepository?.getByDigest, invitationRepository?.lockByDigest, invitationRepository?.getById, invitationRepository?.lockById, invitationRepository?.findPendingByEmail, invitationRepository?.create, invitationRepository?.save,
    supervisorRequestRepository?.getById, supervisorRequestRepository?.lockById, supervisorRequestRepository?.findPendingByEmail, supervisorRequestRepository?.create, supervisorRequestRepository?.save,
    membershipRepository?.listByIdentity, membershipRepository?.listByVerifiedEmail, membershipRepository?.create,
    tenantRepository?.lockById, actorProvider?.getAuthenticatedActor,
    identityProvider?.getAuthenticatedIdentity, tokenProvider?.issue, tokenProvider?.digest,
    idProvider?.createId, clock?.now, audit?.record, unitOfWork?.run
  ];
  if (required.some(item => typeof item !== "function")) {
    throw new TypeError("Invitation, request, membership, tenant, trusted identity/actor, token, clock, audit and unit-of-work ports are required");
  }

  async function actor() {
    const value = await actorProvider.getAuthenticatedActor();
    if (!value || typeof value.id !== "string" || !value.id.trim() ||
        !["tenant", "platform"].includes(value.scope)) {
      throw new AuthorizationError("actor.authenticated");
    }
    if (value.scope === "tenant") {
      if (typeof value.hospitalId !== "string" || !value.hospitalId.trim() || !ROLES.includes(value.role)) {
        throw new AuthorizationError("actor.tenant_membership");
      }
    } else if (value.kind !== "platform_operator" || value.role !== undefined ||
        !Array.isArray(value.capabilities)) {
      throw new AuthorizationError("actor.platform_operator");
    }
    return value;
  }

  async function activeTenantForUpdate(hospitalId) {
    requiredText(hospitalId, "hospitalId");
    const tenant = await tenantRepository.lockById(hospitalId);
    if (!tenant || tenant.id !== hospitalId || tenant.status !== "active") throw new AuthorizationError("tenant.active");
    return tenant;
  }

  async function tenantForInvitation(hospitalId, role, authority) {
    requiredText(hospitalId, "hospitalId");
    const tenant = await tenantRepository.lockById(hospitalId);
    const allowedStatuses = role === "hospital_admin" && authority === "platform_operator"
      ? ["draft", "pending_verification", "active"] : ["active"];
    if (!tenant || tenant.id !== hospitalId || !allowedStatuses.includes(tenant.status)) throw new AuthorizationError("tenant.invitation.status");
    return tenant;
  }

  function assertInvitationAuthority(current, hospitalId, role) {
    if (current.scope === "platform") {
      if (role !== "hospital_admin" ||
          !current.capabilities.includes("tenant.invitation.hospital_admin.create")) {
        throw new AuthorizationError("platform.invitation." + role);
      }
      return "platform_operator";
    }
    if (current.hospitalId !== hospitalId) throw new AuthorizationError("tenant.scope");
    const allowed = {
      hospital_admin: ["nursing_superintendent"],
      nursing_superintendent: ["deputy_superintendent", "ward_incharge"],
      hr_manager: ["staff_nurse"]
    };
    if (!allowed[current.role]?.includes(role)) {
      throw new AuthorizationError("invitation.role." + role);
    }
    return current.role;
  }

  async function createInvitation({ hospitalId, email, role }) {
    const current = await actor();
    const normalizedEmail = normalizeEmail(email);
    if (!ROLES.includes(role) || role === "super_admin" || role === "nursing_supervisor") {
      throw new DomainError("INVITATION_ROLE_INVALID", "This role must use its designated approval workflow");
    }
    const authority = assertInvitationAuthority(current, hospitalId, role);
    const issued = await tokenProvider.issue();
    if (!issued || typeof issued.token !== "string" || !issued.token ||
        typeof issued.digest !== "string" || !issued.digest) {
      throw new DomainError("INVITATION_TOKEN_INVALID", "Secure invitation token could not be issued");
    }
    const now = clock.now();
    const invitation = Object.freeze({
      id: requiredText(issued.id, "invitationId"),
      tokenDigest: issued.digest,
      hospitalId,
      email: normalizedEmail,
      role,
      status: "pending",
      createdBy: current.id,
      authority,
      createdAt: now,
      expiresAt: now + INVITATION_TTL_MS,
      acceptedAt: null,
      acceptedIdentityId: null,
      version: 1
    });
    return unitOfWork.run(async () => {
      const tenant = await tenantForInvitation(hospitalId, role, authority);
      if (role === "hospital_admin" && authority === "platform_operator" && tenant.onboardingEmail !== normalizedEmail) {
        throw new AuthorizationError("tenant.onboarding_email.match");
      }
      const pending = await invitationRepository.findPendingByEmail(hospitalId, normalizedEmail);
      if (!Array.isArray(pending) || pending.length) throw new DomainError("INVITATION_ALREADY_PENDING", "A pending invitation already exists for this email and hospital");
      await invitationRepository.create(invitation);
      await audit.record({
        tenantId: hospitalId, actorId: current.id, action: "tenant.invitation.created",
        targetId: invitation.id, outcome: "success", occurredAt: now,
        role, authority
      });
      return Object.freeze({ invitation, token: issued.token });
    });
  }

  async function requestNursingSupervisor({ hospitalId, email, reason }) {
    const current = await actor();
    if (current.scope !== "tenant" || current.role !== "nursing_superintendent" ||
        current.hospitalId !== hospitalId) {
      throw new AuthorizationError("supervisor_request.create");
    }
    const normalizedEmail = normalizeEmail(email);
    const requestReason = requiredText(reason, "reason");
    const now = clock.now();
    const request = Object.freeze({
      id: requiredText(idProvider.createId(), "requestId"),
      hospitalId, email: normalizedEmail, role: "nursing_supervisor",
      status: "pending_approval", reason: requestReason,
      requestedBy: current.id, createdAt: now,
      expiresAt: now + REQUEST_TTL_MS, reviewedBy: null, reviewedAt: null,
      reviewReason: null, invitationId: null, version: 1
    });
    return unitOfWork.run(async () => {
      await activeTenantForUpdate(hospitalId);
      const pending = await supervisorRequestRepository.findPendingByEmail(hospitalId, normalizedEmail);
      if (!Array.isArray(pending) || pending.length) throw new DomainError("SUPERVISOR_REQUEST_ALREADY_PENDING", "A pending Nursing Supervisor request already exists for this email and hospital");
      await supervisorRequestRepository.create(request);
      await audit.record({
        tenantId: hospitalId, actorId: current.id, action: "tenant.supervisor_request.created",
        targetId: request.id, outcome: "success", occurredAt: now
      });
      return request;
    });
  }

  async function reviewNursingSupervisorRequest({ requestId, decision, reason }) {
    const current = await actor();
    const id = requiredText(requestId, "requestId");
    if (current.scope !== "tenant" || current.role !== "hospital_admin") {
      throw new AuthorizationError("supervisor_request.review");
    }
    if (!["approve", "reject"].includes(decision)) {
      throw new DomainError("SUPERVISOR_DECISION_INVALID", "Decision must be approve or reject");
    }
    const reviewReason = requiredText(reason, "reason");
    return unitOfWork.run(async () => {
      const request = await supervisorRequestRepository.lockById(id);
      if (!request || request.hospitalId !== current.hospitalId) {
        throw new AuthorizationError("tenant.supervisor_request.scope");
      }
      const now = clock.now();
      if (request.status !== "pending_approval" || request.expiresAt <= now ||
          request.role !== "nursing_supervisor" || normalizeEmail(request.email) !== request.email) {
        throw new DomainError("SUPERVISOR_REQUEST_NOT_PENDING", "Request is expired, malformed, or already reviewed");
      }
      await activeTenantForUpdate(request.hospitalId);
      let invitation = null;
      let token = null;
      if (decision === "approve") {
        const existing = await invitationRepository.findPendingByEmail(request.hospitalId, request.email);
        if (!Array.isArray(existing) || existing.length) throw new DomainError("INVITATION_ALREADY_PENDING", "A pending invitation already exists for this email and hospital");
        const issued = await tokenProvider.issue();
        if (!issued || typeof issued.token !== "string" || !issued.token ||
            typeof issued.digest !== "string" || !issued.digest) {
          throw new DomainError("INVITATION_TOKEN_INVALID", "Secure invitation token could not be issued");
        }
        invitation = Object.freeze({
          id: requiredText(issued.id, "invitationId"),
          tokenDigest: issued.digest,
          hospitalId: request.hospitalId,
          email: request.email,
          role: "nursing_supervisor",
          status: "pending",
          createdBy: current.id,
          authority: "hospital_admin_approval",
          sourceRequestId: request.id,
          createdAt: now,
          expiresAt: now + INVITATION_TTL_MS,
          acceptedAt: null,
          acceptedIdentityId: null,
          version: 1
        });
        token = issued.token;
        await invitationRepository.create(invitation);
      }
      const reviewed = Object.freeze({
        ...request, status: decision === "approve" ? "approved" : "rejected",
        reviewedBy: current.id, reviewedAt: now, reviewReason,
        invitationId: invitation?.id ?? null, version: request.version + 1
      });
      await supervisorRequestRepository.save(reviewed);
      await audit.record({
        tenantId: request.hospitalId, actorId: current.id,
        action: "tenant.supervisor_request." + decision, targetId: request.id,
        outcome: "success", occurredAt: now, invitationId: invitation?.id ?? null
      });
      return Object.freeze({ request: reviewed, invitation, token });
    });
  }

  async function acceptInvitation({ token }) {
    const rawToken = requiredText(token, "token");
    const digest = await tokenProvider.digest(rawToken);
    if (typeof digest !== "string" || !digest) {
      throw new DomainError("INVITATION_TOKEN_INVALID", "Invitation token is invalid");
    }
    return unitOfWork.run(async () => {
      const invitation = await invitationRepository.lockByDigest(digest);
      if (!invitation || invitation.tokenDigest !== digest || invitation.status !== "pending" ||
          !ROLES.includes(invitation.role) || invitation.role === "super_admin" ||
          (invitation.role === "nursing_supervisor" && invitation.authority !== "hospital_admin_approval") ||
          normalizeEmail(invitation.email) !== invitation.email ||
          typeof invitation.hospitalId !== "string" || !invitation.hospitalId) {
        throw new DomainError("INVITATION_NOT_VALID", "Invitation is invalid, malformed, revoked, or already used");
      }
      const now = clock.now();
      if (invitation.expiresAt <= now) {
        throw new DomainError("INVITATION_EXPIRED", "Invitation has expired");
      }
      const identity = await identityProvider.getAuthenticatedIdentity();
      if (!identity || identity.authenticated !== true ||
          typeof identity.subject !== "string" || !identity.subject.trim() ||
          identity.emailVerified !== true || typeof identity.verifiedEmail !== "string") {
        throw new AuthorizationError("identity.verified_email");
      }
      const verifiedEmail = normalizeEmail(identity.verifiedEmail);
      if (verifiedEmail !== invitation.email) throw new AuthorizationError("invitation.email_match");
      await tenantForInvitation(invitation.hospitalId, invitation.role, invitation.authority);
      const byIdentity = await membershipRepository.listByIdentity(identity.subject);
      const byEmail = await membershipRepository.listByVerifiedEmail(verifiedEmail);
      if (!Array.isArray(byIdentity) || byIdentity.length !== 0 ||
          !Array.isArray(byEmail) || byEmail.length !== 0) {
        throw new DomainError("ONE_ACCOUNT_ONE_HOSPITAL", "This login identity or verified email is already linked to a hospital");
      }
      const membership = Object.freeze({
        id: requiredText(idProvider.createId(), "membershipId"),
        identityId: identity.subject,
        verifiedEmail,
        hospitalId: invitation.hospitalId,
        roles: Object.freeze([invitation.role]),
        status: "active",
        createdAt: now,
        invitationId: invitation.id
      });
      const accepted = Object.freeze({
        ...invitation, status: "accepted", acceptedAt: now,
        acceptedIdentityId: identity.subject, version: invitation.version + 1
      });
      await membershipRepository.create(membership);
      await invitationRepository.save(accepted);
      await audit.record({
        tenantId: invitation.hospitalId, actorId: identity.subject,
        action: "tenant.invitation.accepted", targetId: invitation.id,
        outcome: "success", occurredAt: now, role: invitation.role
      });
      return Object.freeze({ membership, invitation: accepted });
    });
  }

  async function revokeInvitation({ invitationId, reason }) {
    const current = await actor();
    const id = requiredText(invitationId, "invitationId");
    const revokeReason = requiredText(reason, "reason");
    return unitOfWork.run(async () => {
      const invitation = await invitationRepository.lockById(id);
      if (!invitation) throw new DomainError("INVITATION_NOT_FOUND", "Invitation not found");
      if (current.scope === "tenant") {
        if (current.hospitalId !== invitation.hospitalId) throw new AuthorizationError("tenant.scope");
        const canRevoke = {
          hospital_admin: ["nursing_superintendent", "nursing_supervisor"],
          nursing_superintendent: ["deputy_superintendent", "ward_incharge"],
          hr_manager: ["staff_nurse"]
        };
        if (!canRevoke[current.role]?.includes(invitation.role)) throw new AuthorizationError("invitation.revoke");
      }
      if (current.scope === "platform" && (current.kind !== "platform_operator" || !current.capabilities.includes("tenant.invitation.revoke"))) {
        throw new AuthorizationError("platform.invitation.revoke");
      }
      if (invitation.status !== "pending") throw new DomainError("INVITATION_NOT_PENDING", "Only pending invitations can be revoked");
      const now = clock.now();
      const revoked = Object.freeze({ ...invitation, status: "revoked", revokedAt: now, revokedBy: current.id, revokeReason, version: invitation.version + 1 });
      await invitationRepository.save(revoked);
      await audit.record({ tenantId: invitation.hospitalId, actorId: current.id, action: "tenant.invitation.revoked", targetId: invitation.id, outcome: "success", occurredAt: now });
      return revoked;
    });
  }
  return Object.freeze({
    createInvitation,
    requestNursingSupervisor,
    reviewNursingSupervisorRequest,
    acceptInvitation,
    revokeInvitation
  });
}
