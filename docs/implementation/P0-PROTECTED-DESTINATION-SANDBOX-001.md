# Protected Destination Sandbox — Implementation Note 001

Status: IMPLEMENTED IN ISOLATED MEMORY SANDBOX / NOT DURABLE / NOT PRODUCTION
Related blockers: AUD9-01, AUD9-02

## Delivered

- `src/p0/protected-destination-sandbox.mjs`
- `tests/p0/protected-destination-sandbox.test.mjs`

The sandbox models a protected effect boundary. It accepts a monotonically non-decreasing fence for a resource, rejects stale or missing fencing tokens at effect application, stores one logical effect per idempotency key, rejects key reuse with a changed intent, and exposes a readback method.

## Test evidence

Executed with Node.js v22.16.0 in an isolated local runtime:
- 6 sandbox-specific tests passed;
- 0 failed;
- 0 skipped.

Covered stale-worker rejection after a higher fence, current-token acceptance, readback, duplicate intent, changed-intent conflict, token regression, and missing fence rejection.

## Critical limitations

- State is held in process memory and is lost on restart.
- No database transaction, cross-process lock, durable token sequence, or multi-node concurrency is implemented.
- The fence acceptance method is a sandbox input, not a cryptographically or transactionally verified reservation handoff.
- The effect check and write are synchronous in one JavaScript process; this does not prove atomicity at a real destination.
- The sandbox readback is not an external authoritative readback source.
- No adapter, worker, queue, provider, credential, or production destination is connected.

## Gate status

This is a testable reference for effect-boundary semantics only. It does not close AUD9-01 or AUD9-02. Durable adapter selection remains database-neutral pending CEO ratification of an engine and architecture.
