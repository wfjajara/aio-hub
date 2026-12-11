# Three Environments — Canonical Boundaries and Integration Contract 001

- **Status:** CEO-APPROVED TARGET SPECIFICATION — IMPLEMENTATION INCREMENTAL
- **Effective:** 2026-10-31
- **Authority:** CEO
- **Environments:** AIO Digital Office, AIO Hub, Ecosystem Portal

## AIO Digital Office — management and decision surface

**Purpose:** organization, portfolio, workforce, directorates, budgets, operational intelligence, knowledge, governance and CEO command experience.

**Owns:** organizational structure, project/portfolio records, business priorities, CEO decisions, budget envelopes, operational dashboards and management reporting.

**Must not own:** agent execution runtime, secret vault, durable reservation/fencing authority, provider dispatch, or Hub infrastructure policy.

**Core surfaces:** CEO Global Dashboard and Office Dashboards.

## AIO Hub — shared execution and policy platform

**Purpose:** shared technical platform that safely executes authorized workflows and agents.

**Owns:** identity-to-runtime authorization enforcement, policy engine, central orchestrator integration, agent registry/runtime, workflow engine, durable coordination authority, outbox/dispatcher, destination adapters, approvals as executable gates, execution traces, evidence, security controls, observability and administrative console.

**Must not own:** CEO strategy, corporate portfolio authority, business budget decisions or universal user-facing portal identity presentation.

**Core surface:** Hub Console.

## Ecosystem Portal — access and identity entry point

**Purpose:** unified user entry point and identity experience for Office and Hub.

**Owns:** sign-in experience, session lifecycle, MFA enrollment/challenge, account recovery, account linking and user-facing application routing.

**Must not own:** authorization policy decisions for Office or Hub, workflow execution, agent credentials, business decisions or technical dispatch.

**Core surface:** unified Portal login and application launcher.

## Shared integration contract

1. Portal authenticates the user and issues a verifiable identity assertion with issuer, subject, audience, expiry, issued-at, session ID and authentication context.
2. Office and Hub validate the assertion independently and enforce their own resource/action permissions. A valid Portal session is not universal authorization.
3. Office sends a versioned work request to Hub with request ID, actor/subject, tenant, action, target, business context, policy reference and approval reference.
4. Hub independently evaluates policy and authority; it returns accepted/rejected/blocked with correlation ID and trace reference.
5. Hub publishes execution state and evidence references; Office consumes read-only projections for dashboards.
6. Portal never receives Hub secrets or agent runtime credentials.
7. All cross-environment contracts are versioned, least-privilege, auditable and fail closed on unknown issuer, audience, scope, version, missing approval or incomplete readback.

## Mandatory data contracts

- `IdentityAssertion v1`: issuer, subject, audience, issuedAt, expiresAt, sessionId, authenticationContext, tenantId.
- `OfficeWorkRequest v1`: requestId, actor, tenantId, action, target, businessContext, policyRef, approvalRef, createdAt.
- `HubExecutionReceipt v1`: requestId, correlationId, decision, traceRef, evidenceRefs, acceptedAt, status.
- `OfficeStatusProjection v1`: correlationId, workflowId, state, lastEventAt, evidenceRefs, sourceVersion.

## Separation and failure rules

- Office and Hub remain separate applications/domains and separate authorization domains.
- Portal is the identity entry surface, not an authorization bypass.
- No cross-domain database sharing; use versioned APIs/events.
- No implicit trust from a shared login, shared agent, or shared orchestrator label.
- Unknown status, stale projection, invalid assertion, missing evidence, or policy timeout blocks protected action.
- Read-only projections may be stale only with explicit freshness metadata.
- Preserve original decisions, contracts, and history; add versioned records instead of rewriting history.

## Implementation status

This is the canonical target boundary and contract. It does not claim that the three environments, login, MFA, SSO, APIs, event bus, or production identity provider are already implemented. The first vertical slice is internal to Hub; Portal and Office integration remain subsequent slices with their own tests and evidence.
