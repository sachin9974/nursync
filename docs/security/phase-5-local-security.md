# Phase 5 — Local Server Security Contract

## Identity and access
- Passwords are stored as scrypt hashes; plaintext passwords are never persisted.
- Session tokens are high-entropy random bearer tokens; only SHA-256 token hashes are stored.
- Sessions expire and can be revoked. Login attempts are throttled per server process and source IP.
- All eight approved role names are constrained by the database. No ninth/legacy role is accepted.
- Hospital identity is a singleton in this installation schema. User email is unique within the one-hospital deployment.
- Every patient, ward, attendance, handover and audit query includes the authenticated user's hospital ID.
- Super Admin has no patient-level API permission; local aggregate endpoint only.

## Network
- PostgreSQL is not published to the host or LAN.
- Application API is private to the Compose network.
- Caddy is the only published service and listens on the hospital's explicit LAN IP on HTTPS.
- Caddy's internal CA root must be distributed by hospital IT to managed devices. Staff must never bypass TLS warnings.
- Do not expose gateway ports through router port-forwarding or public DNS.

## Data integrity
- Cross-hospital references are guarded with composite foreign keys.
- Patient assignment, attendance, handover and audit writes are transactional.
- Database migrations are checksummed; an applied migration cannot silently change.
- Backups use age public-key encryption. The private identity is kept offline/separate.
- Restore is destructive and requires an explicit operator action.

## Remaining security release gates
Penetration testing, rate-limit persistence/distributed controls, CSRF review if cookie auth is introduced, session revocation tests, ward-specific assignment tests, audit immutability controls, database least-privilege separation, key rotation and actual multi-workstation TLS acceptance must pass before clinical production approval.
