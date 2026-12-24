# Phase 5 — Runtime Package and Hospital Installation Contract

**Audience:** Hospital IT and authorized deployment engineers  
**Package state:** Foundation scaffold; not a clinical release.

## Package layout

- `on-premise/Dockerfile`: minimal Node runtime image, non-root process.
- `on-premise/compose.yaml`: local service orchestration with loopback-only host binding.
- `on-premise/.env.example`: non-secret configuration defaults only.
- `on-premise/server/`: isolated server entry point and health contract.

## Initial run (development / smoke test only)

1. Install Docker Engine and Docker Compose on a test machine.
2. Copy `.env.example` to `.env`; do not put real hospital secrets in source control.
3. Run `docker compose -f on-premise/compose.yaml up --build`.
4. Confirm `GET http://127.0.0.1:8080/health/live` returns HTTP 200.
5. Confirm `GET http://127.0.0.1:8080/health/ready` returns HTTP 503 with `not_ready`.

The 503 response is expected. It prevents an incomplete foundation from being mistaken for a usable clinical service.

## Network and data safety

- The initial host port is bound to loopback, not the hospital LAN.
- Do not expose this service to ward clients or the internet.
- No database port is published.
- No patient data, real staff data, production credentials or Supabase secrets may be used in this smoke test.
- Do not connect this scaffold to the live Supabase project.
- Do not use this scaffold for patient care, attendance, handover or any production workflow.

## Hospital production prerequisites

A production installer is not delivered by this scaffold. Before LAN exposure, the package must include local authentication, database persistence, server-side role/tenant authorization, audit, TLS ingress, backup/restore, migration safeguards, monitoring, signed releases and tested recovery. Hospital IT must complete an infrastructure assessment and acceptance sign-off.
