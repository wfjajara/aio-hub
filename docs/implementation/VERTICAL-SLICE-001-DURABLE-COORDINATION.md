# Vertical Slice 001 — Durable Coordination and Safe Internal Dispatch

- **Status:** IMPLEMENTED IN REPOSITORY — LOCAL DATABASE EXECUTION NOT YET RUN
- **Workstream:** AUD9-01 / AUD9-02
- **Engine baseline:** PostgreSQL 18 reference implementation; provider/region not selected.
- **Environment:** isolated non-production only.
- **Authority:** CEO, interim Engineering/CTO authority effective 2026-10-31.

## Included in this slice

1. PostgreSQL schema for authority control, scopes, reservations, command acceptance, destination contracts, outbox, and execution events.
2. Transactional command acceptance: authority state, reservation generation, command, outbox intent and trace event are committed together.
3. Durable outbox claim using row locking and `SKIP LOCKED`.
4. Dispatch authorization re-check against the current authority epoch, owner, lease and fencing generation.
5. Fail-closed recovery state: `RESTORE_LOCKED` prevents command acceptance and dispatch until an explicit recovery procedure re-establishes authority.
6. Contract tests for the adapter's transaction boundary and fail-closed behavior.

## Non-negotiable boundaries

- The adapter does not perform network dispatch. It only accepts commands, reserves scopes, persists outbox intent and validates current local authority.
- A local database lock cannot atomically fence an unrelated remote provider. Every external destination still needs an operation-specific contract and destination-side enforcement, or strong idempotency plus authoritative readback. Otherwise it remains MANUAL_ONLY/BLOCKED.
- Database restore can roll back local rows and sequence values. Therefore after any restore, point-in-time recovery, clone, or suspected rollback, the control state must be forced to RESTORE_LOCKED. The authority epoch must be rotated through a separately protected recovery authority that is not rolled back with this database; old-epoch dispatch must be rejected by each protected destination. If that independent recovery authority/destination rejection is not available, the system remains blocked.
- No exactly-once remote effect is claimed.

## Apply and run

Target: PostgreSQL 18 in a disposable local/test environment only.

1. Create an empty database with no production data.
2. Apply `db/migrations/001_coordination_authority.sql`.
3. Insert the initial singleton control row with a newly generated UUID epoch and `ACTIVE` state for the test environment only.
4. Run `npm test` for the reference/contract suite.
5. Run adapter integration tests against the actual PostgreSQL 18 instance, including concurrent acquisition, transaction rollback, worker crash, lease expiry, restore lock and epoch rotation.
6. Capture DB version, migration checksum, test runner version, logs, and readback evidence.

## Acceptance criteria

- [ ] Actual PostgreSQL 18 migration applies cleanly.
- [ ] Two concurrent acquisitions for the same scope cannot both succeed.
- [ ] Reservation + command + outbox are one durable commit.
- [ ] Process termination before commit leaves no partial command/reservation/outbox.
- [ ] Worker claim is recoverable after lease expiry.
- [ ] Old owner/generation/epoch is rejected immediately before protected dispatch.
- [ ] Restore lock prevents any new reservation or dispatch.
- [ ] External protected destination rejects stale epoch/token or uses a proven operation-specific idempotency/readback contract.
- [ ] Unknown and partial outcomes are reconciled, never blindly retried.

## Current honest state

Repository code and SQL are present. The test file is authored but has not yet been executed against a local Node/PostgreSQL runtime in this work session. No PostgreSQL service, cloud provider, paid plan, credential, external destination, CI run, migration execution, production environment, or pilot has been provisioned or verified. AUD9-01 and AUD9-02 remain OPEN/P0 until the checklist is demonstrated.

## Remediation pass 001 — 2026-10-31

The first adapter review findings were addressed in the branch:

- Expired ACTIVE reservation rows are changed to EXPIRED using PostgreSQL time before a replacement reservation is inserted, avoiding collision with the partial unique index.
- Lease validity checks now use PostgreSQL `clock_timestamp()`; application-host `Date.now()` is not used for authority decisions.
- An explicit idempotency key is mandatory. A transaction-scoped PostgreSQL advisory lock serializes retries for the same key. The requested lease duration is persisted as `lease_ms` and included in same-intent comparison.
- Same-key/same-intent requests return the durable prior command/outbox/reservation identifiers. Same-key/different-intent requests fail with `IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_INTENT`.
- Payload hashing uses canonical key ordering for JSON objects.
- Contract tests now cover transaction behavior, restore lock, reservation expiry SQL path, same-intent replay, changed-intent rejection, and required authority fields.
- Added GitHub Actions workflow `.github/workflows/p0-contract-tests.yml` to run `npm run test:p0` on relevant PR/push changes.

### Verification state

- Source and test files were read back from the feature branch after writes.
- GitHub Actions workflow file was created and commit recorded.
- GitHub Actions run [41177994416](https://github.com/wfjajara/aio-hub/actions/runs/41177994416) completed successfully on the PR merge ref, executing `npm run test:p0`: 64 passed, 0 failed, 0 skipped.
- The suite includes model/reference and fake-pool contract tests; this successful CI run is not a PostgreSQL 18 integration test and does not establish real database concurrency or recovery behavior.
- Concurrency, transaction rollback under database faults, process crash recovery, epoch restore/rotation, and destination-side fencing/readback remain unproven.
- AUD9-01 remains OPEN/P0. No merge, production deployment, or pilot authorization is implied by this remediation pass.

## PostgreSQL 18 integration harness — prepared 2026-10-31

Added `tests/p0/postgres18.integration.test.mjs` with an isolated-database suite covering:

- PostgreSQL major-version gate (18+).
- Migration application and required table/index readback.
- Concurrent distinct commands against one scope (only one active reservation may win).
- Concurrent same-key/same-intent retries converging on one durable command/outbox.
- Lease expiry, monotonic fencing generation and stale local-token rejection.
- RESTORE_LOCKED fail-closed behavior.
- Same idempotency key with changed payload rejection.

Added manually triggered workflow `.github/workflows/postgres18-integration.yml` using an ephemeral PostgreSQL 18 service container. It is deliberately `workflow_dispatch` only; it does not trigger a hosted runner automatically on every push. It installs the test-only `pg` client and runs the full P0 suite with `P0_DATABASE_URL`.

### Execution status

- Integration harness and manual workflow: COMMITTED and source READ-BACK pending.
- PostgreSQL 18 integration execution: NOT RUN.
- No hosted runner was started, so no new CI compute usage was initiated by this step.
- The previously successful 64-test fake-pool/model CI run remains separate evidence and must not be represented as a PostgreSQL integration pass.


## Evidence reconciliation — 2026-10-31

This section supersedes earlier statements in this document that the PostgreSQL 18 integration execution was NOT RUN. GitHub Actions run 41185389908 (https://github.com/wfjajara/aio-hub/actions/runs/41185389908) is recorded as successful for the PostgreSQL 18 integration workflow on the runtime baseline commit. The run is evidence for the scenarios actually exercised by that harness: migration/readback, concurrent reservation acquisition, same-key retry convergence, lease-expiry fencing generation, RESTORE_LOCKED, and changed-intent rejection.

This run does NOT prove process-crash recovery, backup restore and independent epoch rotation, destination-side fencing, contract-gated external dispatch, authenticated destination readback, or exactly-once remote effects. The harness workflow currently has workflow_dispatch, pull_request, and branch-scoped push triggers; the earlier description of it as manual-only is stale and corrected here. AUD9-01 and AUD9-02 remain OPEN/P0. No production authorization is implied.
