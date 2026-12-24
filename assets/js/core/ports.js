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
export class TenantRepositoryPort extends RepositoryPort { async create(){throw new Error("TenantRepositoryPort.create must be implemented")} async lockById(){throw new Error("TenantRepositoryPort.lockById must be implemented")} }
export class TenantConfigurationRepositoryPort {
  async getLatest(){throw new Error("TenantConfigurationRepositoryPort.getLatest must be implemented")}
  async lockLatest(){throw new Error("TenantConfigurationRepositoryPort.lockLatest must be implemented")}
  async save(){throw new Error("TenantConfigurationRepositoryPort.save must be implemented")}
}

export class UnitOfWorkPort {
  async run(){throw new Error("UnitOfWorkPort.run must be implemented")}
}

/**
 * Invitation adapters must hash opaque one-time tokens, enforce unique pending
 * invitation keys, and expose lock methods that run inside UnitOfWorkPort.
 */
export class InvitationRepositoryPort {
  async getByDigest(){throw new Error("InvitationRepositoryPort.getByDigest must be implemented")}
  async lockByDigest(){throw new Error("InvitationRepositoryPort.lockByDigest must be implemented")}
  async getById(){throw new Error("InvitationRepositoryPort.getById must be implemented")}
  async lockById(){throw new Error("InvitationRepositoryPort.lockById must be implemented")}
  async findPendingByEmail(){throw new Error("InvitationRepositoryPort.findPendingByEmail must be implemented")}
  async create(){throw new Error("InvitationRepositoryPort.create must be implemented")}
  async save(){throw new Error("InvitationRepositoryPort.save must be implemented")}
}
export class SupervisorRequestRepositoryPort {
  async getById(){throw new Error("SupervisorRequestRepositoryPort.getById must be implemented")}
  async lockById(){throw new Error("SupervisorRequestRepositoryPort.lockById must be implemented")}
  async findPendingByEmail(){throw new Error("SupervisorRequestRepositoryPort.findPendingByEmail must be implemented")}
  async create(){throw new Error("SupervisorRequestRepositoryPort.create must be implemented")}
  async save(){throw new Error("SupervisorRequestRepositoryPort.save must be implemented")}
}
export class InvitationTokenPort {
  async issue(){throw new Error("InvitationTokenPort.issue must be implemented")}
  async digest(){throw new Error("InvitationTokenPort.digest must be implemented")}
}
export class IdProviderPort {
  createId(){throw new Error("IdProviderPort.createId must be implemented")}
}

export class EvidenceRepositoryPort {
  async verifyReference(){throw new Error("EvidenceRepositoryPort.verifyReference must be implemented")}
}
