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
| `TenantRepositoryPort` | Read/write tenant registry records using parameterized, tenant-aware persistence. |
| `TenantConfigurationRepositoryPort` | Read latest and persist immutable configuration versions keyed by tenant and domain. |
| `AuditPort` | Append-only audit entries; actor and tenant references, action, outcome, timestamp and correlation ID; no clinical payloads. |
| `ClockPort` | Supply server time only. |

Adapters must fail closed on timeouts, missing rows, duplicate rows, malformed claims, and persistence errors. Never fall back to a client-supplied hospital or role.

## Endpoint contract

- Tenant operations derive tenant context from the authenticated identity and membership. A requested hospital ID may be accepted only as a consistency assertion; mismatch is denied.
- Platform lifecycle endpoints require a separately designated `platform_operator` actor created by a trusted platform authentication path and the exact capability `tenant.lifecycle.<action>`. Merely having platform scope is insufficient. The hospital `super_admin` role remains aggregate-read-only and is not a tenant lifecycle operator. A tenant Hospital Admin cannot set `scope: "platform"` or self-assign platform capabilities.
- Tenant lifecycle methods accept tenant ID, action and reason only. Actor identity is resolved internally through `TenantActorPort`.
- Configuration publishing accepts tenant ID, domain and values only. Actor identity and role are resolved internally.
- Every repository query and mutation must include tenant scope. Database row-level security is a second enforcement layer, not a replacement for endpoint authorization.
- Audit writes must be part of the same reliable transaction/outbox boundary as the protected mutation. A successful mutation without its required audit record is not an acceptable success state.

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
6. Platform actors cannot read or mutate hospital clinical/workforce records through control-plane scope.\n7. Platform scope without the exact lifecycle capability is denied; the hospital `super_admin` role cannot act as a platform lifecycle operator.
7. Closed/suspended tenant operations are denied without deleting tenant data.
8. Invitation acceptance cannot create a second membership or change the invited tenant/role.
9. Tenant A cannot read/write Tenant B configuration, records, files, cache, events, exports or search results.
10. Audit failure rolls back or prevents reporting success for the protected mutation.
11. Cross-tenant foreign-key references and guessed record IDs are rejected.
12. Platform aggregate endpoints return only approved non-identifying aggregate fields.\n13. A failed audit write rolls back the corresponding tenant or configuration mutation; no partial success is returned.

## Explicitly out of scope

No Supabase schema, RLS, edge function, secret, production data, account, invitation, or live-site change is made by this contract. Concrete adapters must be implemented and tested in an isolated environment, reviewed against the current schema and authentication model, and separately approved before production use.
