# N4 — Adversarial Review of Local Destination Conformance Simulator 001

**Review status:** INITIAL ADVERSARIAL REVIEW — FINDINGS OPEN  
**Reviewed commit:** `c50f33d8251502884eafa43c9855cea2c1fbe71f`  
**Files reviewed:** simulator implementation, simulator tests, simulator design note, P0 workflow and package test script  
**Scope:** source-level review and CI evidence inspection only; no provider or live-system conformance claim.

## 1. Verified CI evidence for reviewed commit

The commit-associated workflows report SUCCESS:
- P0 Contract Tests: run 41208113536.
- Runtime Tests: run 41208113419.
- PostgreSQL 18 Integration: run 41208113389.

Readback of the P0 job log confirms `npm run test:p0` executed `node --test tests/p0/*.test.mjs`; the simulator test file is included. P0 suite result: 120 tests, 119 passed, 0 failed, 1 skipped. The skipped case is the PostgreSQL integration test because this P0 job does not set `P0_DATABASE_URL`.

The separate PostgreSQL 18 Integration workflow initialized its PostgreSQL service and ran the integration test. Its log reports 131 tests, 131 passed, 0 failed, 0 skipped; the PostgreSQL integration subtest contains 11 passing assertions/subtests.

Runtime Tests also completed successfully. These results establish CI execution against the PR workflow checkout, not DynamoDB/provider conformance.

## 2. Findings

### F-01 — Canonical JSON accepts non-JSON object types incorrectly
**Severity:** HIGH for digest correctness; local simulator scope.

`canonicalJson()` sorts enumerable object keys but does not enforce a strict JSON data model. A `Date`, `Map`, or `Set` can canonicalize to `{}`; non-finite numbers serialize as `null`; sparse arrays can produce invalid JSON text; and `BigInt` can throw a native `TypeError` rather than a stable `ConformanceError`. These cases can create collisions or non-portable digest behavior if such values enter the payload boundary.

**Required remediation:** validate and normalize payloads against an explicit JSON-only schema before hashing; reject Date/Map/Set, sparse arrays, undefined, functions, symbols, BigInt, non-finite numbers, cycles, and unsupported prototypes with stable errors. Add negative tests and canonical equivalence tests.

### F-02 — Restore proof epoch is not bound to subsequent fence registration
**Severity:** HIGH for the simulator's restore model; not evidence of a provider defect.

`reconcileRestore({ ..., authorityEpoch })` opens the recovery gate but does not retain the approved recovery epoch. A subsequent `registerGeneration()` can therefore accept a fence carrying a different or pre-restore epoch. The current test only demonstrates that the gate can be opened after truthy boolean inputs; it does not prove epoch binding.

**Required remediation:** retain the recovered authority epoch and require every post-restore fence registration/confirmation to match it; add tests rejecting old and mismatched epochs. Keep the proof inputs explicitly described as test assertions, not cryptographic or independent proof.

### F-03 — Lost-response receipt can bypass explicit unknown reconciliation
**Severity:** MEDIUM for simulator behavior.

After `COMMIT_THEN_LOSE_RESPONSE`, the simulator stores both a receipt and an UNKNOWN marker. A subsequent `executeEffect()` checks the receipt before checking the UNKNOWN marker and can return `DUPLICATE_RECONCILED` without calling `reconcileUnknown()`. This weakens the test model's stated rule that an unknown outcome must be reconciled before retry/replay is treated as resolved.

**Required remediation:** make unresolved-unknown state take precedence over ordinary replay; require explicit reconciliation/readback to clear it, then permit replay. Add a regression test for direct replay immediately after a lost response.

## 3. Additional observations

- The simulator is synchronous and in-process. Its race ordering is sequential test ordering, not concurrent transaction scheduling or a linearizability proof.
- The `independentAuthorityVerified` and `priorOwnersInvalidated` values are caller-supplied booleans. They are not independently authenticated evidence.
- The simulator's readback is an in-memory map lookup, not authenticated provider readback.
- The model does not establish crash durability, cross-process coordination, transaction isolation, provider consistency semantics, or exactly-once external effects.
- The current tests cover the documented happy paths and several failure paths, but do not cover the three findings above.

## 4. Required next gate

1. Remediate F-01, F-02, and F-03 in a separate reviewed change.
2. Add adversarial regression tests for every finding.
3. Run the complete P0, Runtime, and PostgreSQL 18 CI suites against the new exact head commit and inspect logs.
4. Obtain independent code review.
5. Keep AUD9-01 and AUD9-02 OPEN/P0 until real destination-native fencing, authenticated readback, crash/restore recovery with independently established epoch, and external-effect semantics are proven.

## 5. Authorization boundary

This review authorizes no AWS access, credentials, IAM, account discovery, provisioning, table creation, paid resource, live integration, external mutation, merge, or deployment. The DynamoDB approval remains candidate-only; local simulation and successful CI do not change that status.


## Remediation readback — 2026-10-31 (current branch head)

The three source-level findings from this initial review have since been addressed in the current branch snapshot and regression tests:

- **F-01 — strict canonical JSON:** current simulator rejects values outside the strict JSON data model, including unsupported object values, hidden/accessor properties and custom array properties. Regression tests cover these rejection cases.
- **F-02 — restore epoch binding:** current simulator stores the recovery epoch after restore reconciliation and rejects subsequent generation registration with an older/mismatched epoch. A regression test verifies rejection of epoch-5 after recovery was authorized for epoch-6.
- **F-03 — unresolved unknown precedence:** current executeEffect() checks unresolved UNKNOWN state before replaying a stored receipt. A regression test verifies immediate retry after COMMIT_THEN_LOSE_RESPONSE is blocked until reconcileUnknown() performs readback and clears the unknown marker.

The exact code snapshot read back for this review is branch head ce6ae5ad133e3da06ccad54dc07f6f8097335c59. The P0 workflow at this head completed SUCCESS with 123 passed, 0 failed and 1 skipped (the PostgreSQL case is skipped in this separate P0 job because P0_DATABASE_URL is not configured); the dedicated PostgreSQL 18 Integration workflow completed SUCCESS with 135 passed, 0 failed and 0 skipped. Runtime completed 2/2. These are local/isolated test results, not provider conformance.

**Finding disposition:** F-01, F-02 and F-03 are REMEDIATED IN BRANCH / REGRESSION-TESTED. This does not erase the historical initial findings. The review is no longer accurately described as having all three findings open.

**Residual limitation remains:** independentAuthorityVerified and priorOwnersInvalidated are still caller-supplied booleans in the local simulator, not independently authenticated proof. The simulator remains synchronous/in-process; readback remains in-memory. It proves no real provider, distributed linearizability, crash durability, backup restore, independently witnessed epoch ceremony, or destination-native fencing. AUD9-01 and AUD9-02 therefore remain OPEN/P0.

Evidence: [P0 Contract Tests](https://github.com/wfjajara/aio-hub/actions/runs/41230800755), [PostgreSQL 18 Integration](https://github.com/wfjajara/aio-hub/actions/runs/41230800982), [Runtime Tests](https://github.com/wfjajara/aio-hub/actions/runs/41230800875).
