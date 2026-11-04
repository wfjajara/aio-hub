# SEC-REV-001 — Immediate Revocation Design and Implementation Record

- Status: DESIGN RECORDED — IMPLEMENTATION NOT YET VERIFIED
- Priority: P0
- Policy authority: CEO command submitted 2026-11-04
- Policy: IMMEDIATE_REVOCATION
- Scope: AIO Hub dispatch intents that have been durably authorized but have not yet produced an effect.
- Branch: fix/sec-rev-001-immediate-revocation
- Base workstream: feat/aio-hub-durable-vertical-slice-001

## 1. Ratified policy

A revocation must prevent any not-yet-effected intent from producing a destination effect, even if that intent passed the PostgreSQL dispatch gate before revocation. A response or timeout that leaves the effect state ambiguous must remain UNKNOWN and must not be blindly retried.

The policy is approved. This record does not claim implementation or operational enforcement.

## 2. Current verified code path

At the reviewed feature-branch source:
1. PostgresCoordinationAdapter.lockDispatchForContract() validates the APPROVED contract and persists a dispatch_attempt INTENT in a PostgreSQL transaction.
2. The transaction commits and returns an attemptId.
3. provider-neutral-worker invokes adapter.execute() after the durable gate returns.
4. The provider adapter port requires execute/readback/verifyEvidence but does not require a destination-verifiable authorization generation or permit.
5. InMemoryProtectedDestination enforces a resource fencing token at applyEffect(), but has no contract revocation generation check.

Consequently, the current code does not prove immediate revocation at the effect boundary.

## 3. Required implementation contract

The destination effect boundary must atomically validate all of:
- contract identity and version;
- current approval state is APPROVED;
- current authorization/revocation generation equals the generation carried by the dispatch permit;
- permit binds destination, operation, contract digest, intent/attempt identity, idempotency key and payload digest;
- permit is authentic and unexpired, where expiry is part of the destination protocol;
- current resource fencing token.

Revocation must atomically advance the authoritative authorization generation and mark the contract REVOKED/SUSPENDED. A destination must reject any permit carrying an earlier generation. A worker-side check alone is insufficient.

The PostgreSQL dispatch gate must return the authoritative generation bound to the intent. The generation must be persisted with the dispatch attempt and included in a destination-verifiable permit. The destination must check the generation atomically with effect admission; checking it in a separate request followed by an effect request recreates the race.

## 4. Required deterministic race test

1. Create an APPROVED contract at generation G.
2. Claim an outbox item and commit the dispatch gate; capture the permit bound to G.
3. Pause execution immediately before the destination effect boundary.
4. Revoke the contract; atomically advance generation to G+1.
5. Resume the exact paused permit.
6. Assert destination rejects it and no effect exists.
7. Assert durable attempt is classified safely (REVOKED/NO_EFFECT only when destination evidence proves no effect; otherwise UNKNOWN).
8. Assert no automatic retry occurs.
9. Assert a new intent under the revoked contract is denied.
10. Assert a newly approved contract/version with a new generation can be admitted only under its own explicit authorization.

Also test the inverse ordering: if the destination atomically admits the effect before revocation linearizes, the effect is considered already effected and revocation cannot retroactively undo it. The linearization point must be explicit and destination-owned.

## 5. Safety and rollout boundaries

- Do not infer that the in-memory sandbox is a real destination.
- Do not claim live provider conformance without a destination-owned implementation and readback.
- Do not weaken existing fencing, idempotency, UNKNOWN, or recovery-ownership controls.
- Keep AUD9-01 and AUD9-02 open until their separate proof obligations are met.
- No main-branch write, merge, production deployment, external destination mutation, credentials, AWS provisioning, or Neon connection.
- Preserve existing history and all earlier evidence.

## 6. Acceptance criteria

- PostgreSQL migration/schema supports monotonic authorization generation and revocation state.
- Revocation transaction serializes correctly with permit issuance and persists audit evidence.
- A destination-verifiable permit carries the exact authorization generation and intent binding.
- Destination effect admission atomically rejects stale/revoked generations.
- Deterministic post-gate revocation race test passes against PostgreSQL plus the destination enforcement implementation.
- Regression suites pass at the exact resulting commit.
- Security and OPS reviews are attributable and independent; this assistant's own review is not independent attestation.
- Commit, CI run IDs, complete logs, test counts, exit codes, and readback are recorded.
- CEO final gate remains required before merge or any deployment.

## 7. Current disposition

POLICY: APPROVED.
BRANCH: CREATED.
DESIGN: RECORDED.
IMPLEMENTATION: NOT YET VERIFIED.
TESTS: NOT RUN FOR THIS CHANGE.
INDEPENDENT REVIEW: NOT RECEIVED.
PRODUCTION / LIVE DESTINATION: NOT AUTHORIZED.
