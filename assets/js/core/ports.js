export class RepositoryPort{async getById(){throw new Error("RepositoryPort.getById must be implemented")}async save(){throw new Error("RepositoryPort.save must be implemented")}}
export class AuthorizationPort{async assertAllowed(){throw new Error("AuthorizationPort.assertAllowed must be implemented")}}
export class AuditPort{async record(){throw new Error("AuditPort.record must be implemented")}}
export class ClockPort{now(){throw new Error("ClockPort.now must be implemented")}}
export class EventPublisherPort{async publish(){throw new Error("EventPublisherPort.publish must be implemented")}}

/**
 * Trusted server adapters only. Implementations must use verified session claims
 * and server-side persistence; never browser storage or request-controlled fields.
 */
export class AuthenticatedIdentityPort {
  async getAuthenticatedIdentity(){throw new Error("AuthenticatedIdentityPort.getAuthenticatedIdentity must be implemented")}
}
export class TenantActorPort {
  async getAuthenticatedActor(){throw new Error("TenantActorPort.getAuthenticatedActor must be implemented")}
}
export class MembershipRepositoryPort {
  async listByIdentity(){throw new Error("MembershipRepositoryPort.listByIdentity must be implemented")}
}
export class TenantRepositoryPort extends RepositoryPort {}
export class TenantConfigurationRepositoryPort {
  async getLatest(){throw new Error("TenantConfigurationRepositoryPort.getLatest must be implemented")}
  async save(){throw new Error("TenantConfigurationRepositoryPort.save must be implemented")}
}

export class UnitOfWorkPort {
  async run(){throw new Error("UnitOfWorkPort.run must be implemented")}
}
