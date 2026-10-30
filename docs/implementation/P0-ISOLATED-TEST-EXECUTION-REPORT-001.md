# P0 Isolated Test Execution Report — 2026-10-30

## Scope
Executed the two reference-model test files from branch `feat/p0-blocker-resolution-isolated-001` in an isolated local Node.js runtime. No network destination, production system, credential, paid service, or external side effect was used.

## Runtime
- Node.js: v22.16.0
- Command: `node --test /tmp/aio-p0/tests/p0/*.test.mjs`

## Results
- Slice 001 reference model: 12 passed, 0 failed, 0 skipped.
- Slice 002 ports/outbox: 14 passed, 0 failed, 0 skipped.
- Combined after the retry-state correction: **26 passed, 0 failed, 0 skipped**.

## Correction discovered during continued audit
The initial outbox model allowed `assertRetryable()` to return true after confirmed no-effect but did not provide a legal transition back to `PENDING`. This made the retry authorization incomplete as an executable workflow. The model now allows `NO_EFFECT -> PENDING` only through `requeueAfterConfirmedNoEffect()`, which first revalidates the authoritative no-effect state. A further audit found that `recordOutcome()` accepted outcome labels without evidence. It now requires an evidence object and verifies that `classifyOutcome(evidence)` matches the supplied outcome before changing state. Tests prove that missing or mismatched evidence leaves the item unchanged, a second dispatch increments the attempt count, and unknown outcomes remain blocked.

## Coverage represented
- In-memory reservation exclusivity, lease expiry/takeover, monotonic fencing token, renewal rejection, and simulated stale-token rejection.
- Destination contract structural validation.
- Conservative classification of commit/no-effect/partial/unknown/conflicting evidence.
- Retry allowed only after explicit authoritative no-effect proof.
- Idempotency key scope and required execution envelope.
- Outbox duplicate intent, changed-intent conflict, legal transitions, evidence-bound outcome recording, and retry gate.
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
- Slice 001: implemented reference model; 12 tests executed and passed.
- Slice 002: implemented reference ports/outbox model with evidence-bound outcome recording and safe retry requeue; 14 tests executed and passed.
- AUD9-01 Reservation & Fencing: **OPEN / P0**.
- AUD9-02 DestinationContract: **OPEN / P0**.
- No production approval, merge, deployment, database selection, or blocker closure is implied.


## Additional conformance contract created
Created `docs/implementation/P0-ADAPTER-DESTINATION-CONFORMANCE-001.md` defining:
- atomic reservation + command acceptance + outbox persistence;
- destination-side fencing enforcement at the same commit boundary as the effect;
- durable worker claim, crash recovery, and reconciliation rules;
- operation-specific DestinationContract requirements and provenance-bound readback;
- 22 required conformance scenarios (AC-01 through AC-22);
- separate evidence gates for closing AUD9-01 and AUD9-02.

This is a specification and test plan only. It is not evidence that a durable adapter or protected destination exists.


## Protected destination sandbox — follow-on execution
Added:
- `src/p0/protected-destination-sandbox.mjs`
- `tests/p0/protected-destination-sandbox.test.mjs`
- `docs/implementation/P0-PROTECTED-DESTINATION-SANDBOX-001.md`

Sandbox-specific execution on Node.js v22.16.0: **6 passed, 0 failed, 0 skipped**. These six tests were run separately against the sandbox module. They cover stale fencing rejection at the simulated effect boundary, current-token acceptance/readback, idempotent duplicate intent, changed-intent conflict, fencing-token regression, and missing-fence rejection.

The earlier complete reference suite remains 26 passed, 0 failed, 0 skipped. Across the two executions, 32 test cases passed; this is not a single combined test invocation.

The sandbox is process-memory-only. It does not prove durable fencing, transaction isolation, cross-process race safety, failover, or external authoritative readback. AUD9-01 and AUD9-02 remain OPEN / P0.
