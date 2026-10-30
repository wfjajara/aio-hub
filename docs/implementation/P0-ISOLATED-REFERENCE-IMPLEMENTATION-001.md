# P0 Isolated Reference Implementation 001

**Workstream:** AUD9-01 / AUD9-02  
**Branch:** `feat/p0-blocker-resolution-isolated-001`  
**Mode:** isolated repository change; no production connection, credentials, external destination, infrastructure, or paid service.

## Delivered in this slice

- Executable JavaScript domain reference model for lease acquisition, renewal, monotonically increasing fencing tokens, and stale-token rejection at a simulated effect boundary.
- Destination contract structural validation with mandatory destination/operation identity, authority, commit semantics, idempotency scope, readback authority, consistency window, partial-effect policy, unknown-outcome policy, and retry policy.
- Conservative outcome classifier using the canonical states:
  - `CONFIRMED_COMMITTED`
  - `CONFIRMED_NO_EFFECT`
  - `PARTIAL_EFFECT`
  - `OUTCOME_UNKNOWN`
  - `CONFLICTING_EVIDENCE`
- Automatic retry guard: only `CONFIRMED_NO_EFFECT` can pass.

## Test suite

Run with Node.js 20 or later:

```bash
npm run test:p0
```

The tests cover concurrent live reservation rejection, expired lease takeover, monotonic token increase, stale worker rejection, renewal fencing, required contract fields, unknown-outcome policy, authoritative commit/no-effect evidence, timeout/transport ambiguity, partial/contradictory evidence, and retry gating.

## Explicit evidence limitations

This slice is **not** a durable distributed reservation engine and does **not** close AUD9-01. The in-memory implementation is single-process; it does not demonstrate database atomicity, crash recovery, multi-process races, failover, restore, or a real protected destination enforcing fencing.

This slice is **not** a live destination adapter and does **not** close AUD9-02. The contract is validated as data, but no external destination is connected and no authoritative readback has been exercised.

The exact source and test files were copied into a temporary isolated local runtime and executed with Node.js built-in test runner. Result: **12 tests passed, 0 failed, 0 skipped** (12/12). This validates only the reference-model invariants listed above; it does not validate durable storage, multi-process races, crash recovery, failover/restore, or a real destination. The local test run does not imply a GitHub Actions/CI run.

## Next mandatory gates

1. CTO recommends a concrete database/runtime based on the existing ADR-001 evidence; no technology is silently ratified here.
2. CEO ratifies any database/hosting choice and any budget before provisioning.
3. Engineering replaces the in-memory reservation store with a durable transactional adapter and proves atomic acquisition plus monotonically increasing fencing.
4. A protected test destination rejects stale tokens at the effect boundary.
5. A first destination and operation are selected; a destination-specific contract is completed and authoritative readback is exercised.
6. QA and Security independently execute crash/race/recovery/replay/partial-effect tests.
7. Orchestrator reconciles evidence; CEO performs final homologation.

## Current status

- Repository source changes: implemented in this isolated branch.
- Source readback: pending.
- Unit tests: authored, **not executed in this session**.
- AUD9-01: **OPEN / P0**.
- AUD9-02: **OPEN / P0**.
- Production activation: **NOT AUTHORIZED / NOT PERFORMED**.
