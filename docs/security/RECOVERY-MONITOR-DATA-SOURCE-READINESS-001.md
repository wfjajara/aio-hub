# Recovery Monitor Data Source Readiness 001

**Date:** 2026-10-31  
**Scope:** runtime configuration audit, database-path identification, authenticated read-only design, security review, integration preparation and tests.  
**Status:** DESIGN / FAIL-CLOSED IMPLEMENTATION PREPARED / NO LIVE DATA SOURCE.  
**Authority:** CEO execution request `/aio recovery-monitor-data-source-readiness`.

## 1. Executive finding

There is currently **no approved, provisioned, reachable database service for the Recovery Operations Monitor**. The repository contains PostgreSQL 18 reference migrations and a PostgreSQL coordination adapter; these establish the logical database engine and schema target, not a hosted database provider, database instance, connection endpoint, or authorization to provision one.

The existing Vercel `aio-hub` project is documented as a private staging hosting configuration, Git-linked, with SSO protection and no deployment, environment variables, secrets, database, OAuth client or external integration at the last verified project readback. Vercel hosting availability is not a database approval.

**Decision:** retain PostgreSQL 18 as the schema/driver compatibility target. The physical PostgreSQL provider, project, region, network path and database owner remain **NOT SELECTED / NOT APPROVED**. Do not infer an approved database URL from the migrations or Vercel project.

Neon is explicitly excluded from this workstream. No database vendor is to be silently selected.

## 2. Runtime configuration audit

| Surface | Evidence | Finding |
| --- | --- | --- |
| Runtime | `api/index.mjs` returns runtime foundation status and says operational modules are not enabled | Shell only |
| Monitor endpoint | `api/recovery-operations.mjs` default handler returns 503 `RECOVERY_MONITOR_NOT_CONNECTED` | Fail-closed |
| Database adapter | `src/p0/postgres-coordination-adapter.mjs` accepts an injected PostgreSQL-compatible pool | No pool factory / runtime wiring evidenced |
| Schema | Migrations 001–004 define coordination, contracts, attempts and recovery ownership | Reference schema, not proof of deployed DB |
| Package | Node 22.x; no PostgreSQL driver declared in `package.json` | Runtime DB driver not installed/selected |
| Environment configuration | No `.env.example`, deployment env readback, or database endpoint evidence in this branch audit | No configured connection proven |
| Hosting | Vercel private staging project record says Git-linked, no deployment, env vars, DB or secrets | Hosting only; no running backend/data path |
| Authentication | No verified API principal/JWKS middleware or issuer/audience configuration found in monitor runtime | Authentication not wired |

Absence of a repository environment file is not proof that a provider has no settings; the authoritative deployment configuration was not available for a current environment-variable readback in this task. No secret values were requested or inspected.

## 3. Approved database path — decision

### Logical target (existing)

- Engine compatibility: PostgreSQL 18.
- Schema target: migrations `001_coordination_authority.sql` through `004_durable_recovery_ownership.sql`.
- Access route: server-side Vercel Node runtime to PostgreSQL over TLS, only after the physical provider and network policy are approved.
- Query: `getRecoveryOperationsSnapshot({limit})`, current authority epoch only, bounded result set.
- Execution identity: dedicated read-only database role, never a worker/owner role.

### Physical target (not approved)

No current evidence names an approved PostgreSQL hosting service, project, region, instance, private networking path, backup/restore owner, or connection pool configuration. Therefore no endpoint, project or vendor is designated. A separate CEO/CTO gate must choose these before any connection or provisioning.

**Explicit exclusions:** Neon; production database; guessed connection URLs; shared superuser/owner credentials; browser-to-database access.

## 4. Authenticated read-only access design

### Request authentication

The runtime integration must use a server-side authenticator that cryptographically verifies an accepted credential against a pre-approved issuer and trusted JWKS/key source. At minimum it must verify signature and allowed algorithm, issuer, exact audience, expiry/not-before, key ID/rotation, subject and required scope. The endpoint must not trust identity, role or scope supplied in arbitrary headers, query parameters or request JSON.

Required permission: `aiohub:recovery-monitor:read`. Audience and issuer are explicit deployment configuration, not wildcard values. Deny by default when any claim, key, verifier or configuration is missing. No cookie/session bypass or anonymous preview access is implied.

The implementation added an injectable authentication boundary to the handler factory. The default deployed handler remains disconnected and returns 503. The test harness verifies rejection of unverified, wrong-issuer, wrong-audience, empty-subject and under-scoped principals. This is an integration contract; no cryptographic issuer/JWKS provider has been selected or wired.

### Database authentication and least privilege

- Use a dedicated database login such as `aio_recovery_monitor_ro`, not an application owner or migration role.
- Grant only connection, schema usage and SELECT on the minimum required tables/views; explicitly revoke INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, DDL and role administration.
- Prefer a dedicated read-only view exposing only operational metadata required by the monitor; do not expose payload bodies, authorization references, credentials, evidence blobs or unnecessary personal data.
- Set transaction read-only; enforce TLS certificate and hostname verification; restrict inbound network sources; use bounded connection pooling, statement timeout, idle transaction timeout and query row limits.
- No dynamic SQL from request values. The limit is validated and parameterized.
- The adapter now wraps its snapshot query in `BEGIN READ ONLY` / `COMMIT`, with rollback on query error and guaranteed connection release.
- Database access must occur only server-side. Never expose a database credential or pool to browser code.

### Secret handling

No secret is needed for the design/test phase. When separately authorized, credentials must be created only in the selected provider's secure secret manager or Vercel encrypted environment settings, limited to the exact environment and server-side runtime. Do not store secrets in Git, Notion, chat, HTML, logs, screenshots or client-side bundles. Do not request secrets from the user in chat. Document key identifiers and rotation metadata, never secret values.

## 5. Security review

| Threat | Required control | Prepared / current status |
| --- | --- | --- |
| Anonymous or spoofed caller | Cryptographic verifier, issuer/audience/scope validation | Handler boundary + negative tests prepared; real verifier absent |
| Over-privileged DB account | Dedicated SELECT-only DB role and grants audit | Design specified; role not created |
| SQL/data mutation | Explicit read-only transaction and parameterized query | Implemented and unit-tested; database grant not yet verified |
| Secret exposure | Secret manager, server-only runtime, no logging | No secrets created; runtime not wired |
| Cross-epoch data disclosure | Current authority epoch filter | Query implementation present; PostgreSQL integration test required on final commit |
| Unbounded resource use | Limit 1–100, bounded recent rows, timeouts/pool cap | Limit implemented; provider timeout/pool settings pending |
| Sensitive metadata leakage | Minimum projection, no payload/evidence bodies | Current projection is operational metadata; separate read-only view recommended |
| Stale/ambiguous authority | Fail closed on missing authority row or provider errors | Implemented in adapter/handler |
| Deployment exposure | Private staging, SSO, no production | Prior project record documents SSO; current deployment/env readback not repeated here |

**Review result:** implementation is safer than the prior snapshot but not security-approved for live use. The trusted authenticator, physical DB service, DB grants, network/TLS, secret storage, deployment environment and independent security review are unresolved prerequisites.

## 6. Changes prepared in this implementation

1. PostgreSQL snapshot query now runs in an explicit read-only transaction and rolls back on errors.
2. Monitor handler now requires an injected trusted authenticator, exact issuer and audience, verified principal, non-empty subject and `aiohub:recovery-monitor:read` scope before reading data.
3. Default endpoint remains disconnected and fail-closed; no pool, provider, authenticator or credentials are wired.
4. Tests cover read-only transaction boundaries, rollback, authentication failures, issuer/audience/scope rejection, and unavailable data-source behavior.
5. No schema migration was executed and no hosted database was provisioned.

## 7. Acceptance and remaining gates

- [x] Audit repository runtime and schema surfaces.
- [x] Identify logical PostgreSQL 18 target and document that no physical provider is approved.
- [x] Specify authenticated least-privilege read-only architecture.
- [x] Add fail-closed authentication boundary.
- [x] Enforce explicit read-only transaction in snapshot adapter.
- [ ] Select and approve physical PostgreSQL provider/project/region/network.
- [ ] Provision non-production database only after separate approval.
- [ ] Apply migrations in isolated non-production DB and read back schema.
- [ ] Create and independently verify SELECT-only DB role/grants.
- [ ] Configure verified issuer/JWKS and exact audience; test token expiry, rotation, revocation and wrong claims.
- [ ] Configure TLS/network/pool/timeouts and server-side secrets through approved secure controls.
- [ ] Wire pool and authenticator into runtime; preserve 503 until all readiness checks pass.
- [ ] Run end-to-end tests against the selected non-production DB and authenticated runtime.
- [ ] Independent Security & Risk sign-off and CEO gate before enabling the data source.

## 8. Non-actions

No credentials/secrets requested, generated, stored or exposed. No DB vendor selected or provisioned. No database connection attempted. No migrations executed. No OAuth consent or identity provider configured. No Neon connection. No deploy, preview activation, production action, merge, PR readiness change or external write was performed.

**Current state:** READINESS DESIGN PREPARED / TESTS PENDING CI / LIVE INTEGRATION BLOCKED BY DATABASE AND AUTHORITY SELECTION.
