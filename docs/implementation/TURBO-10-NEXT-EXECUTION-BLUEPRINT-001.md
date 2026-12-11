# TURBO 10 — Next Execution Blueprint 001

Date: 2026-10-31
Repository: wfjajara/aio-hub
Base snapshot audited: `feat/aio-hub-durable-vertical-slice-001` @ `3680b7cb9bbaa337ef65f3b06561adaa5d6097d9`
Status: DOCUMENTED / NOT IMPLEMENTED / NOT TESTED
Scope: additive technical planning only; no provider selection, credentials, provisioning, live effects, merge, or deployment.

## Executive disposition

The current vertical slice durably reserves and claims work, validates a persisted DestinationContract at the PostgreSQL dispatch gate, and records a dispatch attempt. The verified execution path stops before a concrete provider worker performs an external effect. The provider port is an interface, not a runtime integration. Therefore the next implementation unit must be a separately testable worker-to-adapter boundary, followed by a provider-specific protected-effect implementation only after a destination and live-test authorization are ratified.

AUD9-01 and AUD9-02 remain OPEN / P0. A passing local or PostgreSQL integration suite is not evidence of remote destination fencing, authenticated remote readback, real crash recovery, or exactly-once external effects.

## 10-front audit result

1. Repository and permission boundary — private repository; branch-scoped work is possible. No permission change was made.
2. Pull request — PR #4 is OPEN, DRAFT, mergeable, and NOT MERGED; base `main`; head SHA recorded above at audit time.
3. Changed-file inventory — 72 files in PR #4, including migrations, coordination adapter, provider port, simulators, tests, workflows, and audit documents.
4. Review state — no submitted PR reviews were returned by the review listing. This is not independent approval.
5. CI snapshot — three workflows on the audited SHA report SUCCESS: P0 Contract Tests, PostgreSQL 18 Integration, and Runtime Tests. These are branch CI results, not production assurance.
6. Package/runtime — Node 22.x; scripts are `test:p0`, `test:runtime`, and `test:all`; no runtime provider SDK is declared in package.json.
7. Repository README — retains explicit non-claims for production runtime, authentication, persistence, integrations, deployment, and live operation.
8. HTTP runtime — `api/index.mjs` reports runtime foundation ready while explicitly stating operational modules are not enabled.
9. Source architecture — P0 implementation includes PostgreSQL coordination, provider-neutral port, protected sandbox, recovery ownership, conformance harness, and DynamoDB fencing simulator; simulator is not a real provider adapter.
10. PR patch and change-surface — PR introduces the workflow, migration, source, test and documentation surfaces; no external destination or live provider call is established by the patch evidence.

## Implementation sequence (proposed; no implementation authorization implied)

### A. Worker boundary

Create a worker entry point that consumes only a durable claimed outbox item. It must:
- reload the persisted command and DestinationContract from the authoritative coordination store;
- validate claim identity, worker lease, scope, owner, authority epoch, fencing generation, contract state/version/digest, destination and operation immediately before adapter invocation;
- use a deterministic execution key derived from the persisted intent;
- write a dispatch-attempt record before crossing the adapter boundary;
- classify timeout/connection loss after possible effect as UNKNOWN, never as safe-to-retry;
- require explicit reconciliation/readback before retry or terminal success.

No worker may accept authority, destination, operation, payload digest, or approval state solely from caller-provided request fields.

### B. Provider adapter contract

The adapter implementation must satisfy a versioned contract with:
- `execute(intent, fencingToken, idempotencyKey)`;
- `readback(executionReference)`;
- `verifyEvidence(readback, expectedIntent, trustContext)`.

The port must define typed outcomes (APPLIED, NOT_APPLIED, UNKNOWN, CONFLICT), bounded timeouts, cancellation semantics, and a prohibition on treating an echoed digest or caller boolean as authenticated evidence. Adapter conformance must be provider-specific and bound to exact adapter build, contract version, source commit, test run and destination identity.

### C. Destination-side fencing

The destination itself must reject stale fencing generations at the effect boundary. Local PostgreSQL validation before dispatch is necessary but insufficient. For a structured record pilot, DynamoDB remains only a candidate design from the earlier decision brief; no destination is ratified. Any future implementation must demonstrate atomic conditional/transactional compare-and-write, durable receipt, monotonic token enforcement and strongly consistent readback. Do not infer equivalent fencing from S3 ETags, Dropbox revisions, or Google Drive metadata.

### D. Recovery and UNKNOWN handling

Test every crash boundary: before claim, after claim, after dispatch-attempt persistence, during adapter call, after remote effect but before local finalization, and during reconciliation. A stale worker must not finalize after takeover. An UNKNOWN attempt must remain fenced from replay until authoritative readback or an explicitly approved compensation path resolves it.

### E. Evidence and reviewer trust

The evidence verifier must resolve the evidence reference from an independently trusted source, authenticate source identity and signature, bind evidence to the exact execution intent and run, and reject caller-controlled verifier callbacks as proof. Reviewer independence requires verified immutable identities and conflict-of-interest controls; distinct strings or a declared boolean are not proof.

## Required acceptance gates

| Gate | Required proof | Current state |
| --- | --- | --- |
| Worker consumes durable claim | Runtime callsite + integration tests | NOT IMPLEMENTED |
| Adapter invokes provider | Concrete adapter + exact provider test | NOT IMPLEMENTED |
| Destination rejects stale token | Destination-native adversarial test | NOT VERIFIED |
| Remote readback authenticates | Trusted source/signature verification | NOT VERIFIED |
| UNKNOWN cannot replay unsafely | Crash-window tests + reconciliation | PARTIAL / LOCAL |
| Restore invalidates old authority | Operational restore + independently established epoch | NOT VERIFIED |
| Independent review | Named, verified independent reviewer evidence | NOT VERIFIED |
| AUD9-01 closure | Complete recovery/fencing evidence matrix | OPEN / P0 |
| AUD9-02 closure | Destination contract + native fencing + authenticated readback | OPEN / P0 |

## CEO gates before any live destination test

A separate explicit approval is required for the exact provider, account/project, region, isolated resource, operation and payload class, IAM permissions, credential handling, maximum cost, test window, rollback/cleanup plan, and readback evidence source. No approval is inferred from this blueprint, PR #4, CI success, or a previous documentary approval.

## Next safe engineering increment

Implement and test the provider-neutral worker orchestration against a deterministic fake adapter and PostgreSQL integration harness only. Keep the fake adapter incapable of network I/O. Include negative tests for stale claim, expired lease, contract mutation/revocation, mismatched scope, duplicate delivery, timeout-after-effect UNKNOWN, stale worker takeover, readback mismatch, and forbidden replay. This remains isolated test work and must not close either P0 finding.

## Evidence and limitations

- Audited PR: https://github.com/wfjajara/aio-hub/pull/4
- Audited branch: https://github.com/wfjajara/aio-hub/tree/feat/aio-hub-durable-vertical-slice-001
- CI runs at audited SHA: 41231192787, 41231192877, 41231193087 (all SUCCESS).
- No source-code implementation was changed by this blueprint.
- This document is an additive planning artifact. It is not an approval to select/provision a provider, create credentials, connect external systems, deploy, merge, or perform live dispatch.
