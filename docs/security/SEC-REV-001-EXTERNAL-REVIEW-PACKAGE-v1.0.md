# SEC-REV-001 — External Security & Risk Review Package

**Package version:** 1.0  
**Prepared:** 2026-11-04  
**Repository:** `wfjajara/aio-hub`  
**Pull request under review:** [PR #5](https://github.com/wfjajara/aio-hub/pull/5)  
**Review target branch:** `fix/sec-rev-001-immediate-revocation`  
**Exact review target commit:** `212336b79f04e0c81e45f74e2e230ce435dce02e`  
**Package branch:** `docs/sec-rev-001-external-review-package`  
**Disposition:** REVIEW REQUIRED — NOT APPROVED

> This package organizes evidence and review questions. It is not an independent audit, security certification, implementation approval, or authorization to merge or deploy.

## 1. Purpose and requested decision

Obtain an attributable review by a reviewer who did not author or implement the changes. The reviewer must independently inspect the PR diff and repository context, reproduce relevant tests where feasible, and publish one of:

- **APPROVE** — only if the stated acceptance criteria are met and residual limitations are explicit.
- **REQUEST CHANGES** — if remediable issues remain.
- **BLOCK** — if a critical safety property is absent or cannot be demonstrated.

The review must identify findings by severity, exact file and line (or commit/path), supporting evidence, required remediation, and retest expectations.

## 2. Review target and scope boundary

Review exactly commit `212336b79f04e0c81e45f74e2e230ce435dce02e` on `fix/sec-rev-001-immediate-revocation`, compared with the PR base `feat/aio-hub-durable-vertical-slice-001` (base SHA `f79bdb464ed765fa9eab417850c0268052e5d4c7`).

The PR is currently **OPEN / DRAFT / NOT MERGED**. Do not silently substitute a later head commit. If the head changes, record the new SHA and review the new diff.

In scope:
- SQL migration 005 and authorization-generation semantics.
- Revocation transaction, locking, monotonicity and conflict behavior.
- Dispatch-attempt generation persistence and permit binding.
- Worker and provider-adapter execution path.
- Destination-side effect admission and its atomicity.
- Idempotency, fencing, UNKNOWN outcomes, retries and recovery.
- Migration compatibility, regression coverage and CI evidence.
- What is and is not enforced by a real external destination.

Out of scope for this review:
- AUD9-01 and AUD9-02 final closure.
- Global M06 completion or certification.
- Production readiness or deployment approval.
- Any live provider mutation or external credential validation.

## 3. Change and evidence inventory supplied with PR #5

The PR description records these changes and evidence:

| Item | Reference | What it claims / provides |
|---|---|---|
| Fixture correction | `d12e1547dd99718467d112465e26e07af50c6b60` | Isolates test destination IDs to avoid a unique-key collision. |
| Adapter-tail restoration | `f747d88babb8f4b768f2451ede02c1acbe5459d0` | Restores the truncated adapter tail from a verified common ancestor while retaining branch-prefix changes. |
| PostgreSQL test setup | `212336b79f04e0c81e45f74e2e230ce435dce02e` | Applies migration 005 and adds destination-effect-admissions schema assertion. |
| PostgreSQL 18 CI | [Workflow run 41895608996](https://github.com/wfjajara/aio-hub/actions/runs/41895608996) | Reported SUCCESS: 163 passed, 0 failed, 0 skipped. |
| PR | [#5](https://github.com/wfjajara/aio-hub/pull/5) | Draft review artifact; not merged. |

The reviewer must open the workflow run, inspect the actual job logs and commit association, and independently confirm the test command, test discovery, counts, exit status and tested SHA. A green workflow is evidence only for the checks it actually executed.

## 4. Previously identified internal review questions — must be independently revalidated

An earlier internal, read-only adversarial pass raised the following concerns. They are **leads for independent verification, not established findings of the external reviewer**:

| ID | Priority | Question to verify |
|---|---|---|
| INT-01 | P0 | Does the authorization generation returned by the PostgreSQL dispatch gate travel through the worker as a bound permit and reach the actual effect boundary? Does the destination itself reject stale generations atomically? |
| INT-02 | P1 | Can NULL or legacy authorization-generation values bypass admission checks? Review SQL three-valued logic, constraints, backfill policy and use of null-safe comparisons. |
| INT-03 | P1 | Do tests exercise genuine concurrency using independent database sessions and deterministic synchronization, or only sequential orderings / a transaction that serializes the operations? |
| INT-04 | P1 | Does admission validate attempt state, contract identity/version/digest, destination, operation, payload and idempotency binding before admitting an effect? |
| INT-05 | P2 | Is every revocation event preserved in an append-only audit history, including prior/new generation, reason, actor and timestamp? |
| INT-06 | P2 | Are design records and implementation claims reconciled with the code and test evidence at the exact reviewed SHA? |

The reviewer should explicitly mark each concern CONFIRMED, NOT CONFIRMED, or NOT TESTABLE, with evidence and rationale.

## 5. Required technical review checklist

### A. Revocation and generation model
- Establish the authoritative source of `authorization_generation`.
- Prove generation is positive, monotonic and cannot wrap or be reset through ordinary paths.
- Inspect concurrent revocations, stale expected-generation conflicts and transaction rollback.
- Verify approval-state transitions and whether re-approval creates a new, explicit authorization.
- Inspect legacy rows, defaults, backfill and NULL behavior.

### B. Dispatch and permit binding
- Trace the full path from contract lock / dispatch gate to persisted attempt, worker intent, adapter port and destination.
- Confirm the exact generation is persisted and cannot be substituted.
- Confirm the permit binds attempt/intent ID, contract ID/version/digest, destination, operation, idempotency key, payload digest and fencing context.
- Determine whether permit authenticity, expiry and replay protection are required and implemented.
- Verify failure behavior if generation or any binding field is absent, stale or mismatched.

### C. Effect-boundary enforcement
- Identify the true destination-owned atomic effect-admission point.
- Determine whether generation validation and effect admission are one atomic operation at that destination.
- Do not treat a PostgreSQL bookkeeping/admission table or in-memory test double as proof that a third-party provider enforces revocation.
- State clearly which destination types are supported and which remain unimplemented/unverified.

### D. SQL and data integrity
- Review migration ordering, transaction boundaries, idempotency and compatibility with the prior schema.
- Inspect constraints, foreign keys, uniqueness, NULL semantics, lock ordering and deadlock behavior.
- Verify retry safety and behavior after process/database failures.
- Review rollback/forward-recovery expectations; do not assume destructive rollback is safe.

### E. Concurrency and state machine
- Require deterministic tests with at least two independent sessions for both linearization orders:
  1. Revocation wins before effect admission: stale permit rejected; no effect.
  2. Effect admission wins first: effect remains recorded; later revocation is not represented as retroactive cancellation.
- Test pause-after-gate / revoke / resume-same-permit.
- Verify UNKNOWN outcomes are never blindly retried and require authoritative reconciliation.
- Verify no duplicate effect under repeated delivery, timeout or worker restart.

### F. Regression and operational safety
- Reproduce the relevant tests at the exact reviewed commit.
- Inspect all changed files and adjacent code paths for regression.
- Confirm logs and evidence do not expose credentials or sensitive payloads.
- Confirm no test silently skips the critical concurrency or destination-enforcement scenarios.

## 6. Minimum acceptance criteria

A positive review must not rely solely on the reported 163 passing tests. At minimum, the reviewer must conclude that:

1. A stale/revoked authorization cannot pass the actual destination effect boundary.
2. The authorization generation is bound end-to-end to the exact dispatch attempt and destination operation.
3. NULL, missing, legacy and mismatched values fail closed.
4. Revocation and effect admission have a clearly defined, destination-owned linearization point.
5. Deterministic concurrent race tests prove both possible orderings.
6. UNKNOWN, timeout, retry and recovery behavior preserve no-blind-retry safety.
7. Migration and regression behavior are acceptable and reproducible.
8. Any limitation where a real external destination lacks enforcement is explicitly documented and prevents overclaiming.
9. Findings, test results and reviewer identity are attributable and independently verifiable.

If the destination-side enforcement is only simulated or represented by PostgreSQL test tables, the reviewer must not approve claims of real-provider immediate revocation. They may recommend a narrower approval of the database coordination component only if the boundary and limitations are explicit.

## 7. Reviewer report template

Please publish a review containing:

- Reviewer identity and relevant independence statement.
- Reviewed PR number, branch and exact head SHA.
- Verdict: APPROVE / REQUEST CHANGES / BLOCK.
- Summary of scope and method.
- Findings table: ID, severity, file/line, evidence, impact, required fix.
- Tests personally run: command, environment/version, exact SHA, result and logs.
- Concurrency and destination-enforcement conclusions.
- Residual risks and unsupported destinations.
- Required follow-up tests.
- Explicit recommendation: may / may not advance to the next gate, and why.

## 8. Evidence links

- [PR #5 — SEC-REV-001](https://github.com/wfjajara/aio-hub/pull/5)
- [PostgreSQL 18 CI run 41895608996](https://github.com/wfjajara/aio-hub/actions/runs/41895608996)
- [Reviewed commit 212336b](https://github.com/wfjajara/aio-hub/commit/212336b79f04e0c81e45f74e2e230ce435dce02e)
- [Review package branch](https://github.com/wfjajara/aio-hub/tree/docs/sec-rev-001-external-review-package)

## 9. Governance and safety restrictions

- PR #5 remains DRAFT until the required review and subsequent gates are satisfied.
- This package does not request or authorize merge, deployment, production activation, live destination mutation, credentials, AWS provisioning, or Neon connection.
- Do not close AUD9-01, AUD9-02 or M06 based solely on this package or the existing CI result.
- Preserve all original commits, branches, evidence and review history.
- The CEO retains final decision authority.
- The assistant that participated in implementation and internal pre-audit is not an independent reviewer and must not self-attest as one.

## 10. Current package status

| Control | Status |
|---|---|
| Target PR and exact SHA identified | CONFIRMED |
| Existing CI evidence linked | RECORDED — independent reproduction pending |
| Internal review concerns documented | RECORDED — external validation pending |
| Review checklist and acceptance criteria | PREPARED |
| Independent reviewer assigned | NOT ASSIGNED |
| Independent review received | PENDING |
| PR merge / production authorization | NOT GRANTED |
