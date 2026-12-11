# P0 Conformance Audit — AC-01 through AC-22

Status: AUDIT DOCUMENTED / NO PRODUCTION CONFORMANCE CLAIM
Branch: feat/p0-blocker-resolution-isolated-001
Scope: AUD9-01 and AUD9-02
Related implementation: Slice 001–004

## 1. Executive result

The Slice 004 evidence evaluator's seven test cases were executed in an isolated Node.js runtime against a local reconstruction of the GitHub-readback source and test cases: 7 passed, 0 failed, 0 skipped. This is not a GitHub Actions run, not a repository checkout/CI result, and not an integrated repository suite.

The commit currently associated with Slice 004 has no pull-request workflow runs or combined status checks returned by GitHub. No durable adapter or production destination is connected. Both P0 blockers remain OPEN.

## 2. AC scenario readiness matrix

Legend:
- MODEL: existing in-memory reference/sandbox can exercise a limited semantic analogue; not production proof.
- REAL: requires a concrete durable adapter, actual destination, process-level fault injection, or authenticated external evidence.
- MIXED: model covers only part; full acceptance requires REAL execution.

| Scenario | Blocker | Readiness | Required proof / gap |
|---|---|---|---|
| AC-01 Concurrent reservations, same resource | AUD9-01 | MIXED | Model rejects sequential live-owner acquisition; real concurrent transactional race and single winner required. |
| AC-02 Concurrent reservations, different resources | AUD9-01 | REAL | Parallelism/isolation and absence of false contention must be measured on the selected durable engine. |
| AC-03 Expired lease takeover, higher fence | AUD9-01 | MODEL + REAL | Reference model covers monotonic in-process token; durable sequence across workers/restarts/failover remains unproven. |
| AC-04 Stale worker rejected at effect boundary | AUD9-01 | MIXED | Sandbox covers sequential stale-token rejection; real destination must atomically enforce the fence with the effect. |
| AC-05 Stale worker races takeover at commit | AUD9-01 | REAL | Requires adversarial concurrent race at the real commit/effect boundary. |
| AC-06 Crash before transaction commit | AUD9-01 | REAL | Requires process termination during real transaction and readback proving no partial acceptance/outbox state. |
| AC-07 Crash after commit and authoritative readback | AUD9-01 | REAL | Requires commit/response-loss fault injection and durable authoritative readback. |
| AC-08 Duplicate command, same intent | AUD9-02 | MIXED | In-memory Outbox models duplicate intent; durable unique constraint/transaction and restart test required. |
| AC-09 Idempotency key reused with changed intent | AUD9-02 | MODEL + REAL | In-memory model rejects changed digest/operation; durable constraint and concurrent collision test required. |
| AC-10 Worker crash before dispatch, safe reclaim | AUD9-01 | REAL | Requires durable claim lease, worker termination and recovery by another worker. |
| AC-11 Worker crash after dispatch, reconcile before retry | AUD9-01 | REAL | Requires ambiguous external dispatch, durable attempt history and retry suppression after restart. |
| AC-12 Commit with lost response confirmed by readback | AUD9-02 | REAL | Requires actual destination commit, dropped response and authenticated authoritative readback. |
| AC-13 Authoritative no-effect proof permits guarded retry | AUD9-02 | MIXED | Classifier/Outbox model covers rule; real destination must issue verifiable no-effect proof within its consistency semantics. |
| AC-14 Timeout/transport error remains unknown | AUD9-02 | MODEL + REAL | Model covers conservative classification; integration must prove no blind retry under real transport failures. |
| AC-15 Partial effect blocks blind retry and enters repair | AUD9-02 | MIXED | Model labels PARTIAL and blocks retry; real partial-effect detection, repair workflow and audit evidence absent. |
| AC-16 Conflicting readbacks block retry | AUD9-02 | REAL | Requires multiple authenticated authoritative observations and conflict/reconciliation behavior. |
| AC-17 Readback inside consistency window remains unknown | AUD9-02 | REAL | Requires destination-specific consistency model, measured window and repeated readback behavior. |
| AC-18 Restart preserves claims, dispatch and attempts | AUD9-01 | REAL | In-memory state is lost on restart; durable persistence and restart recovery must be tested. |
| AC-19 Restore/failover/clock skew preserve fencing | AUD9-01 | REAL | Requires restore/failover exercises, monotonic fencing validation and bounded clock-skew tests. |
| AC-20 Tenant/auth mismatch rejected and audited | AUD9-02 | REAL | Requires actual identity/authorization boundary, tenant isolation and tamper-resistant audit evidence. |
| AC-21 Replayed/substituted evidence rejected | AUD9-02 | REAL | Structural binding exists; cryptographic/provider verification, anti-replay and key/configuration controls are absent. |
| AC-22 Retry/reconciliation creates no duplicate effect | AUD9-02 | MIXED | Sandbox demonstrates one logical effect in memory; durable destination idempotency under retries/crashes/reconciliation required. |

## 3. Slice 004 harness audit findings

### Strengths
- Enumerates AC-01 through AC-22 with blocker ownership.
- Missing scenarios default to NOT_RUN.
- Rejects duplicate and unknown scenario identifiers.
- Requires assertion summaries and evidence references for PASS.
- Requires run metadata and keeps closureEligible false.
- Does not automatically close either P0 blocker.

### Limitations / hardening backlog
1. Metadata validation currently checks presence/non-empty values, not field-specific types, formats, immutable run identity, or binding to a specific commit and environment.
2. Evidence references are stored as strings but are not dereferenced, fetched, authenticated, hashed, or checked for immutability.
3. The harness does not validate that independentReviewer is independent of the implementer/runner.
4. FAIL and INCONCLUSIVE results do not currently require evidence references or structured failure diagnostics.
5. NOT_RUN can be supplied as a result, but the harness does not distinguish an explicit NOT_RUN reason from an absent result.
6. No schema version for the submitted run/report envelope is defined.
7. A reported PASS is a claim submitted to the evaluator, not a verified test execution. The report name/status should continue to be interpreted as reported results until evidence verification is implemented.

These are harness assurance gaps; they do not invalidate the seven isolated evaluator tests.

## 4. Recommended implementation order

1. Harden evidence envelope: schema version, run ID, repository/commit/branch, adapter build and migration hash formats, environment identity, timestamp, typed metadata, result diagnostics and explicit NOT_RUN reasons.
2. Add evidence resolver/verifier interface: immutable artifact digest, source identity, signature/provenance verification, reviewer identity and conflict handling. Keep provider-specific trust configuration outside the generic harness.
3. Select and ratify a durable database/architecture before writing an engine-specific adapter. PostgreSQL 18 remains preliminary only; no engine/provider is selected.
4. Implement transactional reservation + command acceptance + outbox + durable monotonic fencing.
5. Implement destination-specific atomic fencing/idempotency and DestinationContract with authenticated readback.
6. Execute AC scenarios against durable infrastructure, including crash, failover, restore, concurrency, consistency-window, tenant and replay tests.
7. Obtain independent methodological review and submit closure evidence for separate CEO homologation.

## 5. Gate status and restrictions

- AUD9-01: OPEN / P0.
- AUD9-02: OPEN / P0.
- Database engine/provider: NOT RATIFIED / NOT SELECTED.
- PR #2: remain OPEN and DRAFT; do not merge.
- Main branch: untouched.
- No paid provisioning, external credentials, production activation, purchases, external effects or automatic retries authorized by this audit.
- No blocker may close solely because a reference-model test or harness result passes.

## 6. Evidence distinction

- Slice 004 source/test files: implemented and read back from GitHub.
- Slice 004 seven test cases: passed in isolated local execution of the readback-based harness/test snapshot; not CI and not integrated suite.
- AC-01–AC-22 real adapter conformance: NOT RUN.
- Independent audit: NOT COMPLETED.
- CEO homologation: NOT REQUESTED; P0 gates remain open.
