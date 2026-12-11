# Provider-Neutral Worker — Implementation and CI Evidence 001

Date: 2026-10-31
Repository: `wfjajara/aio-hub`
Branch: `feat/aio-hub-durable-vertical-slice-001`
Scope: isolated orchestration code and deterministic fake-adapter tests only.

## Implementation

Added:
- `src/p0/provider-neutral-worker.mjs`
- `tests/p0/provider-neutral-worker.test.mjs`

The worker:
1. Validates the claimed outbox record, worker ownership, digests and authority binding.
2. Validates the injected adapter and exact destination/operation.
3. Calls PostgreSQL `lockDispatchForContract()` before adapter execution; this gate re-reads persisted command, contract, claim, epoch, lease and fencing generation.
4. Requires adapter enforcement mode to match the persisted contract mode (`NATIVE_FENCING` or `IDEMPOTENCY_AND_READBACK`).
5. Treats execute errors and successful execute responses as requiring readback; neither is proof of a committed effect.
6. Persists UNKNOWN, starts reconciliation, then requests adapter readback and evidence verification.
7. Calls durable finalization only when adapter evidence passes structural checks and the coordination store confirms terminal transition.
8. Leaves ambiguous or unverifiable outcomes unresolved and retry-blocked.

No provider SDK, network I/O, credentials, OAuth, external destination, production worker service or live provider implementation was added. The adapter used in tests is deterministic and fake. The worker module is not wired into the HTTP runtime or an always-on worker process.

## Test evidence

The first CI pass exposed a fixture mismatch: the fake coordination gate omitted the persisted `fencingMode` field. The production guard correctly failed closed. The fixture was corrected to return `NATIVE_FENCING`; the guard was retained. A separate negative test verifies mismatch rejection before adapter execution.

Latest branch HEAD: `1aba5ad4d2acca564c94c58b0bec572867be9a33`.

- P0 Contract Tests run [41232051141](https://github.com/wfjajara/aio-hub/actions/runs/41232051141): SUCCESS — 131 tests, 130 passed, 0 failed, 1 skipped.
- PostgreSQL 18 Integration run [41232051096](https://github.com/wfjajara/aio-hub/actions/runs/41232051096): SUCCESS — 142 tests, 142 passed, 0 failed, 0 skipped.
- Runtime Tests on prior worker commit [41232007610](https://github.com/wfjajara/aio-hub/actions/runs/41232007610): SUCCESS. The runtime suite did not change in the final fixture-only commit.

These results verify isolated fake-adapter orchestration and the existing PostgreSQL 18 harness. They do not prove provider conformance, remote destination fencing, authenticated provider readback, real crash/restore recovery, or exactly-once external effects.

## Vercel integration observation

A GitHub check named `Vercel Preview Comments` completed successfully and exposed a PR preview URL:
https://aio-hub-git-feat-aio-hub-durable-7e3363-wfjajara-2123s-projects.vercel.app

This preview check appeared automatically after branch commits through the repository's existing GitHub/Vercel integration. No Vercel deployment action was directly requested or invoked in this execution. The preview is not evidence of production deployment or operational readiness. No further Vercel actions were taken.

## Current disposition

- PR #4 remains OPEN / DRAFT / NOT MERGED.
- AUD9-01 remains OPEN / P0.
- AUD9-02 remains OPEN / P0.
- No provider selected or ratified; no credentials, paid resources, OAuth, external write, production deployment, or merge authorized.
- Next engineering gap: independently authenticated destination-native fencing/readback and full crash/restore/epoch recovery. The current worker is a provider-neutral orchestration slice, not an operational external integration.
