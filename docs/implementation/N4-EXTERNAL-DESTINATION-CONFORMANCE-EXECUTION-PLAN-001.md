# N4 — External Destination Conformance & Recovery Validation

**Status:** CEO-APPROVED MILESTONE / EXECUTION PLAN — NOT PRODUCTION AUTHORIZATION  
**Date:** 2026-10-31  
**Repository:** wfjajara/aio-hub  
**Branch:** feat/aio-hub-durable-vertical-slice-001  
**Related gates:** AUD9-01 (OPEN/P0), AUD9-02 (OPEN/P0)

## 1. Approval and boundary

The CEO approved advancing to the N4 milestone: External Destination Conformance & Recovery Validation. This authorizes engineering analysis, implementation planning, isolated tests, evidence collection, and documentation within the existing repository branch.

It does NOT authorize merge, deployment, paid infrastructure, production activation, external mutations, creation/use of credentials, OAuth consent, or live dispatch. Those require separate, explicit, operation-specific approval.

## 2. Verified baseline at milestone entry

At commit `18f555b716684c5b13d70ebf6acf28a49f993204`, the following GitHub Actions workflows completed SUCCESS:
- P0 Contract Tests
- Runtime Tests
- PostgreSQL 18 Integration

The branch contains:
- PostgreSQL durable coordination and recovery ownership migrations/adapters;
- contract-gated dispatch and worker/outbox coordination;
- a provider-neutral adapter port requiring execute/readback/verifyEvidence;
- a process-local protected-destination sandbox;
- a 22-scenario conformance evidence evaluator;
- Google Drive metadata-only READ-ONLY client/transport.

These components are not equivalent to a connected, production-grade external destination. The provider-neutral port has no network client, credentials, authenticated readback, or destination-native atomic fencing. The sandbox is in-memory. The Google Drive slice blocks mutations and has not completed live OAuth/API verification.

## 3. Destination assessment — no provider selected yet

### Google Drive
- Suitable only for a separately authorized metadata-only live OAuth/readback smoke test under the existing READ_ONLY scope.
- Not suitable as the protected write destination for N4 fencing or effect-commit conformance while mutation remains blocked and the scope is metadata-only.
- No live Google account, token, or Drive data was accessed in this milestone-entry audit.

### Protected write destination

A concrete provider and one low-risk, isolated test operation must be selected before implementation. Selection must document:
- authoritative API and system of record;
- test-only resource boundary and cleanup/retention policy;
- authentication principal and least-privilege scope;
- idempotency-key semantics;
- destination-native fencing or a transactionally enforced protective gateway;
- authoritative readback and consistency window;
- timeout, partial-effect, unknown-outcome, retry, and repair semantics.

No provider is ratified by this plan. If the provider cannot enforce fencing atomically at the effect boundary, it remains MANUAL_ONLY for autonomous dispatch.

## 4. Work packages and exit evidence

| Work package | Required output | Exit condition |
|---|---|---|
| N4-01 Provider selection | Provider/operation decision record and threat model | Exact API, identity, test resource, authority and enforcement semantics documented; CEO approval obtained where required |
| N4-02 Adapter implementation | Concrete adapter implementing execute/readback/verifyEvidence | Fail-closed behavior; credentials supplied only through approved secure runtime mechanism |
| N4-03 Destination fencing | Effect-boundary enforcement | Stale token rejected atomically at destination or approved protective gateway |
| N4-04 Authenticated readback | Provenance-bound evidence envelope | Readback proves commit/no-effect/partial/unknown and binds destination, operation, idempotency key, digest and correlation ID |
| N4-05 Adversarial conformance | AC-01..AC-22 results for applicable concrete adapter | Real durable boundaries; concurrency, lost response, stale worker, unknown outcome and duplicate intent tested |
| N4-06 Crash/restore validation | Reproducible crash/restart and backup-restore evidence | Token monotonicity, ownership, dispatch state and reconciliation survive recovery; independent review |
| N4-07 Audit closure package | Evidence matrix, logs, hashes, runbooks, reviewer record | AUD9-01/AUD9-02 closure criteria independently reviewed; CEO separately authorizes any closure/production step |

## 5. Mandatory safety rules

1. No blind retry after dispatch may have started; reconcile authoritative destination state first.
2. Lease expiry alone is not proof of no external effect.
3. Local pre-dispatch fencing checks do not substitute for atomic destination-side fencing.
4. Transport success is not proof of commit.
5. A caller-supplied evidence object or boolean is not authenticated provider evidence.
6. Missing, stale, conflicting, or unauthenticated evidence fails closed.
7. Test doubles and in-memory sandboxes must never be reported as live provider conformance.
8. No production secrets or access tokens may be pasted into chat, source code, or repository files.

## 6. Current blockers

- No protected write destination/provider selected or ratified.
- No live authenticated provider adapter.
- No destination-native atomic fencing evidence.
- No authenticated authoritative readback evidence.
- No real process-crash/restart drill covering all dispatch windows.
- No actual backup restore and independent epoch-rotation ceremony evidence.
- Independent security/operations review not completed.

AUD9-01 and AUD9-02 therefore remain OPEN / P0. N4 is in execution planning and baseline verification, not production homologation.

## 7. Next controlled action

Prepare a provider/operation decision brief comparing candidate destinations against the requirements in Section 3. Do not connect credentials, grant OAuth, mutate external resources, provision paid services, or dispatch operations until the CEO approves the exact provider, test resource, permissions, and operation.
