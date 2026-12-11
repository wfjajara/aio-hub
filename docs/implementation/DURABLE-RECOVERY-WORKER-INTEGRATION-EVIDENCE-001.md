# Durable Recovery Ownership — Worker Integration Evidence 001

Date: 2026-10-31
Repository: `wfjajara/aio-hub`
Branch: `feat/aio-hub-durable-vertical-slice-001`
PR: #4 (OPEN / DRAFT / NOT MERGED)
Scope: worker orchestration with durable recovery ownership; fake provider adapter only.

## Implementation

Updated `src/p0/provider-neutral-worker.mjs` to:
1. Keep the PostgreSQL contract/authority dispatch gate before adapter execution.
2. Persist the attempt as UNKNOWN after an execute response or ambiguous execute error.
3. Require a separately configured durable recovery authorization and acquire a PostgreSQL recovery ownership lease before readback.
4. Bind readback finalization to the recovery ID, reconciler identity, monotonically increasing recovery generation and authority epoch.
5. Delegate final evidence verification and lease revalidation to `verifyDispatchOutcome()`; worker-side evidence assertions are not accepted as authoritative proof.
6. Release recovery ownership only after durable terminal finalization. If ownership is lost, superseded or cannot be acquired, the worker leaves the attempt UNKNOWN and retry-blocked.

Updated `tests/p0/provider-neutral-worker.test.mjs` with cases for recovery ownership success, ambiguous execute errors, unverified readback, ownership acquisition failure, lost/superseded lease, and actor mismatch.

## Commit and readback

- Worker implementation commit: `ba214984f67ed4625ef4d5d9e858507e1b0f62d4`.
- Worker test commit: `6e9aa288e82f76c7aef7e5e868618bd8bc96ffcd`.
- Worker source blob readback at test commit: `f2c21ee38abba4a272ca57c97ee0046d745b79b4`.
- Test source blob readback: `4c3ec607dbb8350e7b88f68a482df72a7eed0d21`.

## CI evidence for commit 6e9aa288e82f76c7aef7e5e868618bd8bc96ffcd

- P0 Contract Tests — run [41232482497](https://github.com/wfjajara/aio-hub/actions/runs/41232482497): SUCCESS.
- Runtime Tests — run [41232482556](https://github.com/wfjajara/aio-hub/actions/runs/41232482556): SUCCESS.
- PostgreSQL 18 Integration — run [41232482467](https://github.com/wfjajara/aio-hub/actions/runs/41232482467): SUCCESS. Job and verification step completed successfully.

These workflow results establish that the repository's P0 suite, runtime suite and PostgreSQL 18 integration suite passed for the recorded commit. The workflow job metadata did not expose per-test output counts in this readback, so no new test-count claim is made.

## Limits and open gates

- Provider adapter remains deterministic/fake; no live external destination was called.
- The test evidence does not establish destination-native fencing, provider-authenticated readback, an independent production trust verifier, real provider crash/restore behavior, or exactly-once remote effects.
- No production worker process was enabled or wired into the HTTP runtime.
- No provider credentials, OAuth, paid resources, external writes, production deployment or merge were authorized.
- The PR preview is an automatically generated branch preview only; it is not production readiness.
- AUD9-01 and AUD9-02 remain OPEN / P0.
