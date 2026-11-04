# AIO Hub — Preliminary Adversarial Engineering Review v1.0

- Review date: 2026-11-04
- Reviewed source commit: `80049c1cd316a4fcec57907760bfc9a6a2a49bcc`
- Review branch: `feat/aio-hub-durable-vertical-slice-001`
- Review type: AI-assisted static adversarial review of source and test evidence
- Disposition: **PRELIMINARY FINDINGS RECORDED — NOT AN INDEPENDENT ATTESTATION**
- Scope: OPS lifecycle/recovery and Security/Risk dispatch, contract, fencing, evidence and CI boundaries
- AUD9-01: OPEN/P0. AUD9-02: OPEN/P0.

## 1. Evidence reviewed

Source files at the exact target SHA:
- `src/p0/destination-contract.mjs`
- `src/p0/ports-and-outbox.mjs`
- `src/p0/postgres-coordination-adapter.mjs`
- `src/p0/provider-adapter-port.mjs`
- `src/p0/provider-neutral-worker.mjs`
- `src/p0/provider-neutral-recovery-worker.mjs`
- `src/p0/provider-neutral-recovery-supervisor.mjs`
- `src/p0/recovery-ownership.mjs`
- `src/p0/dispatch-attempt-lifecycle.mjs`
- `src/p0/protected-destination-sandbox.mjs`
- `tests/p0/postgres18.integration.test.mjs`
- `scripts/verify-network-isolation.mjs`
- `.github/workflows/orchestrator-acceptance.yml`
- `docs/implementation/AUD9-02-DURABLE-CONTRACT-INTEGRATION-PLAN.md`
- `docs/implementation/N4-DYNAMODB-FENCING-PROTOCOL-DESIGN-001.md`
- `docs/operations/DIGITAL-OPS-01-ownership-blockers-homologation.md`

CI evidence:
- Exact source commit checkout, isolated network probe and Orchestrator suite: [run 41757592996](https://github.com/wfjajara/aio-hub/actions/runs/41757592996), SUCCESS; 12/12 passed, 0 failed, 0 skipped.
- P0 contract, runtime and PostgreSQL 18 integration runs at the target SHA: 41756176351, 41756176402, 41756176333, all SUCCESS.
- CI evidence is test evidence, not proof of a live destination or production deployment.

## 2. Findings

### SEC-REV-001 — Contract revocation window after durable dispatch gate
- Severity: **P1 — OPEN / NEEDS TARGETED RACE TEST**
- Evidence:
  - `PostgresCoordinationAdapter.lockDispatchForContract()` locks and validates the approved contract, then persists a dispatch-attempt INTENT and commits.
  - `dispatchClaimedOutboxItem()` invokes `adapter.execute()` only after the gate call has returned.
  - The PostgreSQL integration test proves revocation wins when it obtains the contract row lock before the dispatch gate. It does not test revocation after the gate commits but before `adapter.execute()` reaches the destination.
  - The provider adapter port and local fencing simulator do not demonstrate that the protected destination checks current contract approval/revocation state. The destination-side fencing token is a separate control.
- Risk: if revocation is intended to stop all not-yet-effected commands immediately, a revocation can occur in the interval after the database gate commits and before the external effect. The durable INTENT may still proceed.
- Required resolution:
  1. CEO/architecture must define whether revocation cancels already-authorized INTENTs or only future gate admissions.
  2. If immediate cancellation is required, introduce a destination-enforced revocation/authorization generation or a destination-verifiable short-lived permit; an application-side check alone cannot close the remote race.
  3. Add a deterministic test that pauses the worker after gate commit, revokes the contract, resumes the worker and asserts the defined safe outcome at the effect boundary.
- This is a design/test coverage gap requiring proof; this review does not claim a live exploit or provider vulnerability.

### SEC-REV-002 — Mutable CI dependency references
- Severity: **P2 — HARDENING**
- Evidence:
  - `.github/workflows/orchestrator-acceptance.yml` references `actions/checkout@v4` by mutable major tag.
  - It pulls and runs `node:22-bookworm-slim` by mutable tag rather than a digest-pinned reference.
- Risk: future tag movement can change the action or runtime image used by later validation runs, reducing reproducibility and increasing supply-chain exposure.
- Required resolution: pin third-party actions to reviewed full commit SHAs and pin the runtime image by digest; document an intentional update process. The successful run's observed image digest is evidence of that run only, not a pin for future runs.

### OPS-REV-001 — Recovery supervisor has no per-item execution deadline
- Severity: **P2 — OPERATIONAL HARDENING**
- Evidence:
  - `runRecoverySupervisor()` awaits adapter resolution and recovery worker calls directly.
  - The recovery worker awaits readback and evidence verification without a local deadline/cancellation contract.
  - A stalled provider adapter or verifier can hold a supervisor slot indefinitely; bounded `maxItems` and `concurrency` do not bound wall-clock duration.
- Required resolution: define adapter-level deadlines/cancellation, preserve ambiguous outcomes as UNKNOWN on timeout, and add tests for hung adapter resolution/readback/verifier while ensuring the supervisor can report partial progress and continue safely.

## 3. Controls observed working in the reviewed source

- Contract identity/version/digest, approval state, destination and operation are checked in the durable dispatch gate.
- Outbox claim and authority lease are checked using PostgreSQL time.
- A stale scope/owner/fencing generation is rejected before dispatch intent creation.
- The legacy authority-only dispatch method fails closed.
- Ambiguous provider responses are marked UNKNOWN and are not automatically retried.
- Recovery ownership uses a trusted authorizer hook, durable lease/generation history and current-lease revalidation during finalization.
- Evidence authenticity is explicitly delegated to a configured verifier; structural binding alone is not treated as authenticity.
- The in-memory protected destination is clearly documented as a process-local model, not a live destination.

These are source-level observations and bounded test claims, not live provider conformance.

## 4. Operational and security disposition

| Gate | Review result |
|---|---|
| Static source review | COMPLETED — PRELIMINARY |
| Exact-commit Orchestrator CI | PASS |
| Network-isolation CI at exact source SHA | PASS |
| Contract revocation post-gate race | NOT TESTED — P1 |
| CI dependency pinning | HARDENING OPEN — P2 |
| Recovery supervisor deadlines | HARDENING OPEN — P2 |
| Live destination-native fencing/readback | NOT IMPLEMENTED / NOT PROVEN |
| Backup restore + independent epoch rotation + stale destination token rejection | NOT PROVEN |
| Attributable independent OPS reviewer | NOT RECEIVED |
| Attributable independent Security/Risk reviewer | NOT RECEIVED |
| AUD9-01 | OPEN/P0 |
| AUD9-02 | OPEN/P0 |

## 5. Explicit limits

This document is an AI-assisted preliminary adversarial review authored within the same assistant execution context. It is not independent human review, not an independent agent attestation, not a cryptographic signature, and not a role-holder acceptance. It must not be used to satisfy the independent OPS or Security/Risk review gate.

No live destination, AWS account, credential, provider endpoint, production database, external mutation, merge, deployment or main-branch write was used or authorized. Neon remains disconnected.

## 6. Recommended next engineering action

Implement the post-gate contract-revocation race test and make the intended revocation semantics explicit. This is the highest-priority newly identified engineering gap before any destination pilot. Keep AUD9-01 and AUD9-02 open until their full destination and recovery proof obligations are satisfied.
