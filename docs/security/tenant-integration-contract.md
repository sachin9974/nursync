# Tenant server-integration contract

Status: feature-branch contract; no production adapter or database integration is authorized.

## Trust boundary

All adapters in this contract execute in a trusted server environment. Browser JavaScript may call an authenticated endpoint, but it must never construct authoritative identity, actor, hospital, role, lifecycle authority, or membership claims.

The request handler must:
1. Validate the authentication session/token with the configured identity provider.
2. Resolve the immutable identity subject from the verified session, not from request JSON, URL, headers supplied by the client, or browser storage.
3. Load every membership row for that identity, including suspended and revoked rows. The one-account/one-hospital invariant is violated if the complete result contains anything other than exactly one row.
4. Validate the membership identity reference, hospital ID, status, and assigned roles.
5. Load the hospital tenant and require an active tenant for operational access.
6. Construct the actor context on the server from the verified subject, validated membership, assigned role, and server-controlled scope.
7. Pass the actor only through the injected `TenantActorPort`. The caller must not be able to pass an actor argument to a control-plane method.

## Required adapters

| Port | Required behavior |
|---|---|
| `AuthenticatedIdentityPort` | Return authenticated subject and authentication status from a verified server session. |
| `TenantActorPort` | Return the current server-derived actor: immutable actor ID, `tenant` or `platform` scope, validated hospital ID and one authorized role where applicable. |
| `MembershipRepositoryPort` | Query all membership states for the immutable identity subject; never filter out revoked/suspended/duplicate rows before the invariant check. |
| `TenantRepositoryPort` | Create and read/write tenant registry records using parameterized, tenant-aware persistence; provide transaction-scoped `lockById`. |
| `TenantConfigurationRepositoryPort` | Read latest, transaction-lock latest version, and persist immutable configuration versions keyed by tenant and domain. |
| `AuditPort` | Append-only audit entries; actor and tenant references, action, outcome, timestamp and correlation ID; no clinical payloads. |
| `ClockPort` | Supply server time only. |
| `EvidenceRepositoryPort` | Verify each evidence reference belongs to the submitting hospital, expected evidence category, and authorized upload context; return metadata only. |
| `InvitationRepositoryPort` | Store token digests only; provide `lockByDigest` and `lockById` inside the active unit of work. |
| `SupervisorRequestRepositoryPort` | Store tenant-bound requests and provide `lockById` inside the active unit of work. |
| `InvitationTokenPort` / `IdProviderPort` | Cryptographically secure one-time token issue/digest and collision-resistant server-generated IDs. |

Adapters must fail closed on timeouts, missing rows, duplicate rows, malformed claims, and persistence errors. Never fall back to a client-supplied hospital or role.

## Endpoint contract

- Tenant operations derive tenant context from the authenticated identity and membership. A requested hospital ID may be accepted only as a consistency assertion; mismatch is denied.
- Platform lifecycle endpoints require a separately designated `platform_operator` actor created by a trusted platform authentication path and the exact capability `tenant.lifecycle.<action>`. Tenant registration requires `tenant.create`; verification review requires `tenant.verification.review`; closure review/export recording requires their separate exact capabilities. Merely having platform scope is insufficient. The hospital `super_admin` role remains aggregate-read-only and is not a tenant lifecycle operator. A tenant Hospital Admin cannot set `scope: "platform"` or self-assign platform capabilities.
- Tenant lifecycle methods accept tenant ID, action and reason only. Actor identity is resolved internally through `TenantActorPort`.
- Configuration publishing accepts tenant ID, domain and values only. Actor identity and role are resolved internally. Nursing Superintendent and HR Manager require an explicit server-controlled tenant delegation flag for the relevant configuration domain; Hospital Admin owns the delegation. Configuration fields are allowlisted by domain and nested values must be JSON-compatible immutable snapshots.
- Every repository query and mutation must include tenant scope. Database row-level security is a second enforcement layer, not a replacement for endpoint authorization.
- Audit writes must be part of the same reliable transaction/outbox boundary as the protected mutation. A successful mutation without its required audit record is not an acceptable success state.

## Invitation and membership endpoint contract

All invitation endpoints execute on the trusted server. The invitation service is not a browser-side authorization boundary.

### Who may invite or approve

| Initiator / approver | Allowed workflow |
|---|---|
| Designated platform operator | Invite Hospital Admin only, with `tenant.invitation.hospital_admin.create`; this is not the hospital `super_admin` role. |
| Hospital Admin | Invite Nursing Superintendent; approve/reject Nursing Supervisor requests; revoke invitations for these roles. |
| Nursing Superintendent | Invite Deputy Superintendent and Ward Incharge; request Nursing Supervisor; revoke only their delegated invitations. |
| HR Manager | Invite Staff Nurse through the nursing-employee onboarding workflow; revoke only Staff Nurse invitations. |
| Nursing Supervisor | No direct invitation authority is granted by this phase. |
| Hospital Super Admin | Aggregate-read-only; no invitation, approval, tenant lifecycle, or hospital data mutation authority. |

A Nursing Supervisor request is created by a Nursing Superintendent and can be approved or rejected only by the Hospital Admin of the same hospital. Approval creates one pending, role-bound Nursing Supervisor invitation in the same transaction as the request status change. Rejection requires a reason and creates no invitation. Deputy Superintendent and Ward Incharge assignment remains directly controlled by the Nursing Superintendent; no Hospital Admin approval step is added.

### Invitation data and acceptance

- Platform may issue the initial Hospital Admin invitation while the tenant is `draft` or `pending_verification`; the destination must exactly match the registered onboarding contact email. Acceptance grants only onboarding access until the hospital is activated. All other invitations require an active tenant. Invitation tenant ID, normalized destination email, role, creator, authority, creation time and expiry are immutable after creation. The role and tenant are never read from acceptance request payload.
- Supported invitation roles are Hospital Admin, Nursing Superintendent, Deputy Superintendent, Ward Incharge and Staff Nurse under their respective authority. Nursing Supervisor is issued only after Hospital Admin approval. Hospital Super Admin is never an inviteable hospital role.
- Generate high-entropy opaque one-time tokens on the server. Persist only a cryptographic digest; never persist, audit or log the raw token. Return the raw token only to a trusted email-delivery adapter, never to browser UI or client logs.
- Acceptance requires an authenticated identity with a verified email claim from the identity provider. Normalize and compare that verified email with the invitation email; do not accept a client-supplied email as proof.
- Before creating membership, query all membership states for the identity and all membership states for the verified email. Either result being non-empty denies acceptance, including suspended or revoked memberships. This enforces one login identity and one verified email to one hospital.
- Membership is created with exactly the invitation's hospital ID and exactly one invited role. Additional roles require a separate authorized role-assignment workflow; invitation acceptance cannot grant them.
- Invitation acceptance, invitation status consumption, membership creation and audit write share one database transaction. Lock the invitation row by token digest inside that transaction. Concurrent replay must result in at most one accepted membership.
- Supervisor request review and invitation revocation also use row locks inside the same transaction as their state mutation and audit entry.
- Enforce database unique constraints for identity ID, normalized verified email, invitation token digest, and one pending invitation or Nursing Supervisor request per normalized email and hospital. Application pre-checks are not a substitute for those constraints.
- Pending invitations expire after seven days. Expired, revoked, accepted or unknown tokens fail closed. Revocation requires a reason and is permitted only to the authority that owns the invited role or a designated platform operator with the explicit revoke capability.
- Invitation email delivery is a separate trusted adapter. Delivery failure must leave an auditable, retryable pending invitation or trigger an explicit revoke; it must not silently create membership.

### Required invitation negative tests

1. Hospital Super Admin cannot invite Hospital Admin or exercise platform operator capabilities.
2. Platform operator without the exact Hospital Admin invitation capability is denied.
3. Hospital Admin, Nursing Superintendent and HR Manager cannot invite roles outside their delegation.
4. Nursing Supervisor cannot be invited directly; approval by the same-hospital Hospital Admin is required.
5. Deputy Superintendent and Ward Incharge invitations do not acquire an extra Hospital Admin approval.
6. Hospital A invitation or supervisor request cannot be created, reviewed, revoked or accepted through Hospital B context.
7. Unverified email, email mismatch, expired token, unknown token, revoked token and replay are denied.
8. An identity or verified email with any existing membership state cannot join another hospital.
9. Invitation payload edits cannot change tenant or role; acceptance creates exactly one invited role.
10. Concurrent token replay or concurrent supervisor review cannot create duplicate membership/invitation outcomes.
11. Audit failure rolls back invitation creation, acceptance, revocation, and supervisor approval/rejection.
12. Raw invitation tokens never appear in stored invitation rows or audit records.

## Persistence and isolation requirements

- Use immutable tenant IDs; do not use editable hospital names as tenant keys.
- Enforce a unique constraint on the identity-to-hospital membership relationship so one identity cannot acquire a second hospital membership. The application still checks all rows and fails closed.
- Tenant-owned tables carry a non-null tenant key. Composite uniqueness and foreign keys include the tenant key where relationships cross tenant-owned tables.
- RLS policies derive the tenant from trusted database session claims or a server-controlled transaction context. Never trust a raw client-settable tenant GUC or request parameter as the sole policy predicate.
- Background jobs, storage paths, cache keys, events, search indexes, exports and read models must include tenant scope and independently validate authorization at access time.
- Platform aggregate reporting must use approved aggregate views only; it must not expose patient or staff identifiers or permit drill-through to tenant records.

## Mandatory negative integration tests

1. Missing, expired, invalid, or forged session is denied.
2. Zero, duplicate, revoked, suspended, or identity-mismatched membership is denied.
3. A valid Hospital A session requesting Hospital B is denied at the endpoint and persistence layer.
4. A client-supplied actor ID, role, hospital ID, or platform scope is ignored; server actor remains authoritative.
5. Tenant actors cannot invoke platform lifecycle actions.
6. Platform actors cannot read or mutate hospital clinical/workforce records through control-plane scope.
7. Platform scope without the exact lifecycle capability is denied; the hospital `super_admin` role cannot act as a platform lifecycle operator.
8. Closed/suspended tenant operations are denied without deleting tenant data.
9. Invitation acceptance cannot create a second membership or change the invited tenant/role.
10. Tenant A cannot read/write Tenant B configuration, records, files, cache, events, exports or search results.
11. Audit failure rolls back or prevents reporting success for the protected mutation.
12. Cross-tenant foreign-key references and guessed record IDs are rejected.
13. Platform aggregate endpoints return only approved non-identifying aggregate fields.
14. A failed audit write rolls back the corresponding tenant or configuration mutation; no partial success is returned.

## Explicitly out of scope

No Supabase schema, RLS, edge function, secret, production data, account, invitation, or live-site change is made by this contract. Concrete adapters must be implemented and tested in an isolated environment, reviewed against the current schema and authentication model, and separately approved before production use.


## Adapter implementation checklist (before any production wiring)

- Implement invitation, supervisor-request, membership and tenant repositories with parameterized queries and the row-lock methods required by the ports.
- The row-lock methods must use the active transaction and lock the matching tenant ID, configuration tenant/domain version, invitation digest/ID, or supervisor request ID; an in-memory lock or UI-only state is insufficient.
- The Hospital Admin onboarding endpoint must use `resolveOnboarding` only and expose verification submission; it must not reuse the normal tenant operational context before activation.
- Enforce unique constraints for identity, normalized verified email, token digest and role/tenant invitation identifiers.
- Ensure the unit-of-work adapter uses one database transaction with rollback on any audit or repository error.
- The token provider must use a cryptographically secure random generator and a one-way digest; token values must be redacted from logs, traces, errors and analytics.
- Email delivery receives the raw token only inside the trusted server boundary. Never expose it to browser JavaScript.
- Test adapters against an isolated database with two tenants, duplicate/revoked memberships, expired/replayed tokens, concurrent accept/review/revoke attempts and forced audit failures.
