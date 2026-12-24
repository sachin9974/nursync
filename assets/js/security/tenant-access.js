import { AuthorizationError, DomainError } from "../core/errors.js";
import { ROLES } from "./policy.js";

const ACTIVE_MEMBERSHIP = "active";
const ACTIVE_TENANT = "active";

export function createTenantAccessGuard({ identityProvider, membershipRepository, tenantRepository }) {
  if (!identityProvider?.getAuthenticatedIdentity || !membershipRepository?.listByIdentity || !tenantRepository?.getById) {
    throw new TypeError("Trusted identity, membership, and tenant adapters are required");
  }

  async function resolve() {
    const identity = await identityProvider.getAuthenticatedIdentity();
    if (!identity || identity.authenticated !== true || typeof identity.subject !== "string" || !identity.subject.trim()) {
      throw new AuthorizationError("session.authenticated");
    }
    const memberships = await membershipRepository.listByIdentity(identity.subject);
    if (!Array.isArray(memberships) || memberships.length !== 1) {
      throw new DomainError("TENANT_MEMBERSHIP_INVALID", "An account must have exactly one hospital membership");
    }
    const membership = memberships[0];
    if (!membership || membership.identityId !== identity.subject || membership.status !== ACTIVE_MEMBERSHIP ||
        typeof membership.id !== "string" || !membership.id.trim() ||
        typeof membership.hospitalId !== "string" || !membership.hospitalId.trim() ||
        !Array.isArray(membership.roles) || membership.roles.length === 0 ||
        membership.roles.some(role => !ROLES.includes(role)) ||
        new Set(membership.roles).size !== membership.roles.length) {
      throw new AuthorizationError("membership.active");
    }
    const tenant = await tenantRepository.getById(membership.hospitalId);
    if (!tenant || tenant.id !== membership.hospitalId || tenant.status !== ACTIVE_TENANT) {
      throw new AuthorizationError("tenant.active");
    }
    return Object.freeze({
      identityId: identity.subject,
      hospitalId: tenant.id,
      roles: Object.freeze([...membership.roles]),
      membershipId: membership.id
    });
  }

  return Object.freeze({
    resolve,
    async resolveOnboarding() {
      const identity = await identityProvider.getAuthenticatedIdentity();
      if (!identity || identity.authenticated !== true || typeof identity.subject !== "string" || !identity.subject.trim()) throw new AuthorizationError("session.authenticated");
      const memberships = await membershipRepository.listByIdentity(identity.subject);
      if (!Array.isArray(memberships) || memberships.length !== 1) throw new DomainError("TENANT_MEMBERSHIP_INVALID", "An account must have exactly one hospital membership");
      const membership = memberships[0];
      if (!membership || membership.identityId !== identity.subject || membership.status !== ACTIVE_MEMBERSHIP ||
          typeof membership.id !== "string" || !membership.id.trim() ||
          typeof membership.hospitalId !== "string" || !membership.hospitalId.trim() ||
          !Array.isArray(membership.roles) || !membership.roles.includes("hospital_admin") ||
          membership.roles.some(role => !ROLES.includes(role)) || new Set(membership.roles).size !== membership.roles.length) {
        throw new AuthorizationError("onboarding.hospital_admin");
      }
      const tenant = await tenantRepository.getById(membership.hospitalId);
      if (!tenant || tenant.id !== membership.hospitalId || !["draft", "pending_verification"].includes(tenant.status)) {
        throw new AuthorizationError("tenant.onboarding");
      }
      return Object.freeze({
        identityId: identity.subject, hospitalId: tenant.id,
        roles: Object.freeze(["hospital_admin"]), membershipId: membership.id,
        accessMode: "onboarding",
        allowedActions: Object.freeze(["tenant.verification.submit"])
      });
    },
    async assertTenantAccess(requestedHospitalId) {
      const context = await resolve();
      if (requestedHospitalId !== undefined && requestedHospitalId !== context.hospitalId) {
        throw new AuthorizationError("tenant.scope");
      }
      return context;
    },
    async assertRole(role) {
      if (!ROLES.includes(role)) throw new AuthorizationError("role.invalid");
      const context = await resolve();
      if (!context.roles.includes(role)) throw new AuthorizationError("role." + role);
      return context;
    }
  });
}
