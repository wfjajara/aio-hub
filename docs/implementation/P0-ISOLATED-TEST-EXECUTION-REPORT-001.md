# P0 Isolated Test Execution Report — 2026-10-30

## Scope
Executed the two reference-model test files from branch `feat/p0-blocker-resolution-isolated-001` in an isolated local Node.js runtime. No network destination, production system, credential, paid service, or external side effect was used.

## Runtime
- Node.js: v22.16.0
- Command: `node --test /tmp/aio-p0/tests/p0/*.test.mjs`

## Results
- Slice 001 reference model: 12 passed, 0 failed, 0 skipped.
- Slice 002 ports/outbox: 11 passed, 0 failed, 0 skipped.
- Combined: **23 passed, 0 failed, 0 skipped**.

## Coverage represented
- In-memory reservation exclusivity, lease expiry/takeover, monotonic fencing token, renewal rejection, and simulated stale-token rejection.
- Destination contract structural validation.
- Conservative classification of commit/no-effect/partial/unknown/conflicting evidence.
- Retry allowed only after explicit authoritative no-effect proof.
- Idempotency key scope and required execution envelope.
- Outbox duplicate intent, changed-intent conflict, legal transitions, and retry gate.
- Adapter port method requirements.

## Limitations — critical
These are tests of an in-memory reference model only. They do NOT demonstrate:
- durable or transactional reservation across processes;
- fencing enforcement by a real protected effect destination;
- database atomicity for command acceptance + reservation + outbox;
- durable worker claiming, leases, crash recovery, or failover;
- a real destination adapter or authoritative readback;
- restore/backup behavior or independent security/QA homologation.

## Status
- Slice 001: implemented reference model; tests executed and passed.
- Slice 002: implemented reference ports/outbox model; tests executed and passed.
- AUD9-01 Reservation & Fencing: **OPEN / P0**.
- AUD9-02 DestinationContract: **OPEN / P0**.
- No production approval, merge, deployment, database selection, or blocker closure is implied.
