import { AuthorizationError, DomainError } from "../core/errors.js";

const ACTIVE_MEMBERSHIP = "active";
const ACTIVE_TENANT = "active";

/**
 * Server-side application service. identityProvider and repositories must be
 * trusted adapters; never implement them with browser storage or request data.
 */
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
    if (membership.identityId !== identity.subject || membership.status !== ACTIVE_MEMBERSHIP ||
        typeof membership.hospitalId !== "string" || !membership.hospitalId.trim()) {
      throw new AuthorizationError("membership.active");
    }

    const tenant = await tenantRepository.getById(membership.hospitalId);
    if (!tenant || tenant.id !== membership.hospitalId || tenant.status !== ACTIVE_TENANT) {
      throw new AuthorizationError("tenant.active");
    }

    return Object.freeze({
      identityId: identity.subject,
      hospitalId: tenant.id,
      roles: Object.freeze([...(membership.roles ?? [])]),
      membershipId: membership.id
    });
  }

  return Object.freeze({
    resolve,
    async assertTenantAccess(requestedHospitalId) {
      const context = await resolve();
      if (requestedHospitalId !== undefined && requestedHospitalId !== context.hospitalId) {
        throw new AuthorizationError("tenant.scope");
      }
      return context;
    },
    async assertRole(role) {
      const context = await resolve();
      if (!context.roles.includes(role)) throw new AuthorizationError("role." + role);
      return context;
    }
  });
}
