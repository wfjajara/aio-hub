# AUD9-02 — Durable Destination Contract Integration Plan

**Project:** AIO Hub  
**Control:** AUD9-02 / P0  
**Status:** DOCUMENTED — implementation not yet verified  
**Branch:** feat/aio-hub-durable-vertical-slice-001  
**Baseline:** PostgreSQL 18 integration run 41180364176 (71 passed, 0 failed)

## 1. Objective

Make an approved, versioned, operation-specific DestinationContract a mandatory prerequisite for any autonomous dispatch. Contract validation must occur inside the same durable authority boundary that validates current authority epoch, reservation owner, lease and fencing generation.

A contract stored or validated only in application memory is not sufficient. A structurally valid contract is not proof that its owner approved it or that destination evidence is authentic.

## 2. Current verified boundary

The PostgreSQL 18 integration suite currently proves, for the isolated test database:

- migration creates the existing authority tables and partial unique reservation index;
- concurrent distinct commands on one scope admit only one live reservation;
- same-key/same-intent concurrent retries converge to one durable command;
- expired lease replacement increments the fencing generation and rejects the stale token;
- RESTORE_LOCKED blocks new commands;
- changed intent under an existing idempotency key is rejected.

The suite does not yet prove contract-gated dispatch. The adapter's current `lockDispatchForAuthority` validates local authority and reservation state but does not load and validate a persisted approved contract or bind the dispatch to a contract version.

## 3. Required durable model

The next migration should preserve the existing migration and add a forward-only migration. It must not rewrite or delete historical contract records.

Required persisted contract identity:

- `contract_id` (stable UUID);
- `destination_id`, `operation`, `version`;
- `approval_state` and immutable approval reference/actor/time;
- canonical contract document (JSONB) and SHA-256 digest;
- owner identity and accountable owner reference;
- creation, approval, suspension and revocation timestamps/references.

Required execution binding:

- command and outbox records bind to `contract_id`, `contract_version` and `contract_digest`;
- uniqueness and foreign-key rules prevent ambiguous contract selection;
- dispatch reads the exact version bound at acceptance; it must never silently substitute a newer version;
- only APPROVED contracts may authorize autonomous execution;
- DRAFT, SUSPENDED, REVOKED, missing, expired, malformed or digest-mismatched contracts fail closed;
- contract updates create a new immutable version; approval/revocation history remains auditable.

The persisted document must contain the complete operation-specific DestinationContract fields defined in `src/p0/destination-contract.mjs`, including system of record, readback authority, request schema, idempotency scope, commit point/semantics, atomicity boundary, fencing enforcement, consistency model, readback window/query, partial-effect policy, failure semantics, retry policy, unknown-outcome policy, audit retention, correlation policy, owner and approval state.

## 4. Transactional acceptance and dispatch gate

Acceptance must resolve a specific approved contract for the exact `destination_id + operation`, validate its canonical digest, and persist its identity/version/digest on the command and outbox in the same transaction as reservation and command acceptance.

Immediately before any external effect, a provider-specific dispatcher must atomically validate:

1. coordination authority is ACTIVE and epoch matches;
2. scope owner, reservation, lease and fencing generation are current;
3. outbox claim is owned by this worker and has not expired;
4. command, outbox and persisted contract bindings match exactly;
5. contract remains APPROVED and its immutable digest matches;
6. operation and destination match the contract;
7. the destination adapter supports the contract's declared fencing/idempotency and readback guarantees.

A local database lock cannot fence an external service by itself. The protected destination must enforce the fencing token, or provide a rigorously specified idempotency-plus-authoritative-readback contract. Otherwise execution remains MANUAL_ONLY or BLOCKED. No exactly-once remote-effect claim is permitted without destination-side evidence.

## 5. Evidence and outcome handling

Evidence must be bound to contract ID/version/digest, authority epoch, destination, operation, idempotency key, payload digest and correlation ID.

Structural binding is not authenticity. A destination-specific verifier must authenticate source identity and provenance. Outcomes remain distinct:

- CONFIRMED_COMMITTED;
- CONFIRMED_NO_EFFECT;
- PARTIAL_EFFECT;
- OUTCOME_UNKNOWN;
- CONFLICTING_EVIDENCE.

Timeouts and transport errors are UNKNOWN, never assumed to mean NO_EFFECT. Automatic retry is permitted only after authoritative proof of no effect and only if the exact contract retry policy allows it.

## 6. Required integration tests

The real PostgreSQL 18 suite must include:

- approved contract persisted and selected for exact destination + operation;
- missing contract blocks acceptance/dispatch;
- DRAFT, SUSPENDED and REVOKED contracts fail closed;
- operation or destination mismatch fails closed;
- contract version/digest mismatch fails closed;
- contract cannot be silently replaced after command acceptance;
- concurrent contract revocation versus dispatch has a deterministic serializable/locking outcome;
- expired worker claim cannot dispatch;
- stale authority epoch or fencing generation cannot dispatch;
- no dispatch can proceed if destination enforcement mode is MANUAL_ONLY;
- readback evidence must be bound to the exact contract version and execution intent;
- forged/unverified evidence remains NOT_VERIFIED;
- timeout/partial/conflicting outcome cannot be flattened to success or retried automatically.

Tests must assert durable database state after each scenario, not only in-memory return values.

## 7. Recovery phase (AUD9-01)

After contract-gated dispatch is integrated, add isolated destructive/recovery tests:

- terminate worker before claim, after claim, after dispatch-intent persistence and after destination response;
- restart workers and prove deterministic recovery without duplicate effect;
- restore database backup into an isolated clone and verify RESTORE_LOCKED;
- prove old authority epochs and fencing tokens are rejected by the protected destination;
- rotate epoch only through an independent authority mechanism;
- prove recovery cannot unlock when independent epoch rotation or destination rejection cannot be demonstrated.

A restored database must remain RESTORE_LOCKED until independent epoch re-establishment and protected-destination rejection of old epochs are evidenced. If this cannot be demonstrated, remain BLOCKED.

## 8. Closure gate

AUD9-02 remains OPEN/P0 until the integration and all required PostgreSQL 18 tests pass, source and destination enforcement are evidenced, and independent review confirms the evidence. AUD9-01 remains OPEN/P0 until crash recovery, restore, independent epoch rotation and stale-worker rejection are proven.

A green CI badge alone does not close either audit. This document records the implementation plan; it is not evidence that the controls have been implemented.


## Evidence reconciliation — 2026-10-31

The repository's PostgreSQL 18 integration run 41185389908 (https://github.com/wfjajara/aio-hub/actions/runs/41185389908) is recorded as successful and supports only the database scenarios enumerated in the corresponding integration harness: migration/readback, concurrent reservation acquisition, same-key retry convergence, lease-expiry fencing generation, RESTORE_LOCKED, and changed-intent rejection. It does not establish contract-gated dispatch. The adapter's lockDispatchForAuthority still lacks persisted approved-contract loading/version binding and no external dispatcher or destination-side enforcement has been demonstrated.

The workflow .github/workflows/postgres18-integration.yml is configured with workflow_dispatch, pull_request, and branch-scoped push triggers; any previous statement that it is manual-only is superseded. AUD9-02 remains OPEN/P0. AUD9-01 remains OPEN/P0 for crash/recovery/restore and independent epoch/destination rejection proof. Green CI does not close either audit.


## Evidence update — 2026-10-31

The current PostgreSQL 18 integration harness now exercises `lockDispatchForContract()` and verifies persisted contract identity/version/digest and approval checks, rejection of suspended and revoked contracts, deterministic serialization against concurrent revocation, rejection of expired worker claims and expired authority leases, and durable dispatch-intent persistence. The tests also verify that ambiguous provider outcomes remain UNKNOWN and block retry, and that outcome finalization is blocked if the contract is revoked during verification.

Successful CI evidence: PostgreSQL 18 run 41187162864; P0 contract tests 41187162822; runtime tests 41187162913. The expired-claim and expired-authority-lease cases assert zero dispatch-attempt rows after rejection.

Scope remains bounded to the isolated PostgreSQL integration harness and test verifier. No live destination adapter, destination-native fencing, authenticated provider readback, or production remote-effect proof has been established. AUD9-02 and AUD9-01 remain OPEN/P0.

## Evidence update — 2026-10-31 (protected sandbox payload integrity)

The in-memory protected destination sandbox now recomputes the canonical SHA-256 digest from a structured-cloned payload snapshot before accepting an effect. The committed snapshot is recursively frozen so mutation of the caller's original object or the returned readback object cannot silently change the stored in-memory effect. The regression test verifies both mutation paths.

Commit `afe16a9056a50530cf1b56a4f2779a2089da0c3e` passed P0 Contract Tests run 41187665031, Runtime Tests run 41187665083, and PostgreSQL 18 Integration run 41187665023 (all SUCCESS). These runs validate the repository test suites only; the new payload-snapshot behavior remains an in-memory conformance model.

No real provider transport, durable destination, destination-native fencing, authenticated remote readback, crash recovery, restore/epoch rotation, or exactly-once external effect is established. AUD9-01 and AUD9-02 remain OPEN/P0; no production dispatch, merge, or deployment is authorized.


## Evidence reconciliation — 2026-10-31 (latest verified branch snapshot)

This addendum supersedes the earlier sections above that described the dispatch gate as absent. Those sections remain in the file as historical baseline statements; the current branch has advanced since that baseline.

- `lockDispatchForContract()` now loads and locks the persisted outbox/command/contract binding and checks exact contract identity, version, digest, approval state, destination and operation inside the PostgreSQL transaction. It also validates worker claim ownership/expiry and current authority lease before persisting a dispatch attempt and execution event.
- The worker claim expiry decision now uses PostgreSQL `clock_timestamp()` via the `claim_live` projection, rather than the application process clock.
- PostgreSQL 18 integration coverage includes binding/version/digest checks, suspended/revoked contract rejection, concurrent revocation serialization, expired claim and expired authority lease rejection (with no dispatch-attempt row), durable dispatch-intent persistence, and blocking retry for unresolved UNKNOWN outcomes.
- The provider-neutral adapter port defines enforcement modes and fails closed for MANUAL_ONLY, mismatched or unapproved contracts. This is a capability contract/test model, not a connected provider implementation.
- The protected destination sandbox verifies payload digest and snapshot immutability only in process memory. It is not a durable or remote destination.
- At commit `c4ed59334ca46270193a833654ac5316289d09c3`, GitHub Actions reports P0 Contract Tests SUCCESS, Runtime Tests SUCCESS and PostgreSQL 18 Integration SUCCESS.

**Still OPEN/P0:** real destination-native fencing or a concrete approved idempotency-plus-authoritative-readback implementation; authenticated provider evidence/readback; destination-specific operation contracts and owner approval; crash/restart reconciliation; backup restore with independent epoch rotation and rejection of old fencing tokens at the protected destination; independent security/operations review. The current Google Drive component is metadata READ-ONLY and does not implement a remote mutation destination or prove external effect fencing.

No green test result is evidence of production authorization. No live external destination, production credential, provider provisioning, migration on production, merge or deployment is authorized by this update.


## Evidence refinement — 2026-10-31 (durable recovery ownership)

The earlier statement that recovery ownership exists only as a pure model is superseded for the current branch. Migration `004_durable_recovery_ownership.sql` persists recovery leases and history. `PostgresCoordinationAdapter` implements acquisition, current-lease assertion and terminal-only release using PostgreSQL transactions, row locks and `clock_timestamp()`; acquisition requires an injected trusted recovery authorizer.

The PostgreSQL 18 integration harness verifies unauthorized reconciler rejection, live-owner exclusion, expired lease takeover with a higher generation, stale owner rejection, no release before terminal outcome, lease expiry during the evidence-verification interval blocking finalization, successful isolated-verifier finalization, release, and persisted EXPIRED/RELEASED generation history. It also verifies outbox lease reclamation by a replacement worker without duplicating the durable command.

These are bounded durable coordination/recovery tests, not proof of a real provider readback, production identity service, actual process termination at every crash point, real backup restore, independent epoch rotation, or remote destination stale-token rejection. The integration restore scenario simulates a locked state and epoch change in the isolated database; it does not restore a backup.

AUD9-02 and AUD9-01 remain OPEN/P0 for the external destination, authenticated readback and full restore/crash proof obligations stated above.
