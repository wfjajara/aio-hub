# AUD9-03..AUD9-08 — Normative Resolution Specification 001

- Project: AIO Hub
- Status: DOCUMENTARY DESIGN / DRAFT FOR CEO RATIFICATION
- Scope: AUD9-03 through AUD9-08
- Branch: docs/aud9-03-08-resolution-specification-001
- Authority: CEO
- Relationship: complements AUD9-01/AUD9-02 and does not close either P0 blocker
- Implementation status: NOT IMPLEMENTED
- Independent review: NOT PERFORMED (role not instantiated)

## 0. Decision and evidence boundaries

This document makes the six audit findings testable at the specification level. It does not select a database, cloud provider, region, queue, identity provider, or production architecture. It does not create real destination contracts. It does not claim runtime, integration, or production evidence.

Terms:
- MUST / MUST NOT: normative requirement for a conforming implementation.
- SHOULD / SHOULD NOT: default requirement; deviations require a recorded rationale and CEO acceptance where risk is material.
- UNKNOWN: not evidenced or not configured; never coerce to false, zero, or success.
- NOT RUN: no execution evidence exists.
- CEO decision: a decision reserved for the CEO; a recommendation is not a decision.

## 1. AUD9-03 — identity, canonicalization, uniqueness and retention

### 1.1 Identity model

The implementation MUST maintain distinct immutable identifiers for:
- tenant_id
- project_id
- workflow_id
- task_id
- cycle_id
- attempt_id
- operation_id
- dispatch_id
- destination_id
- operation_type
- idempotency_key
- reservation_scope_id
- fencing_token
- event_id
- trace_id
- evidence_id
- contract_version

Identifiers MUST NOT be reused for a different logical object. A retry creates a new attempt_id but preserves the same logical operation_id and idempotency_key when it represents the same intended effect. A materially changed intent MUST receive a new operation_id and a new idempotency_key; it MUST NOT silently mutate an existing intent.

### 1.2 Canonical key scope

The uniqueness scope for an idempotency key is the tuple:

(tenant_id, destination_id, operation_type, idempotency_key)

The system MUST store a canonical intent digest alongside the key. The digest MUST be computed from a versioned canonical serialization of the semantically relevant request fields, excluding volatile transport metadata (timestamps, trace IDs, retry counters). Canonicalization MUST define:
- field inclusion/exclusion and schema version;
- object-key ordering;
- Unicode normalization;
- number and decimal representation;
- null vs omitted semantics;
- array ordering semantics;
- time-zone and timestamp normalization;
- binary/file digest representation;
- treatment of secret and personal data (no secret material in keys or logs).

Same scoped key + same intent digest returns the existing logical operation and does not create a second effect. Same scoped key + different digest is a hard conflict, audited and blocked. The system MUST NOT automatically create a new key to evade a conflict.

### 1.3 Reservation and fencing identity

Reservation uniqueness is scoped to (tenant_id, destination_id, operation_type, reservation_scope_id). The fencing token MUST be allocated by the authoritative coordination store, be strictly increasing within the reservation scope, and never regress or be reused after failover, restore, backup recovery, or migration. If monotonicity cannot be proven after recovery, the scope MUST be quarantined and dispatch disabled until a new epoch/namespace is established with an auditable non-reuse proof.

The token is a concurrency authority, not a credential. It MUST be validated at the effect boundary, not only by the worker.

### 1.4 Retention and tombstones

Idempotency records and tombstones MUST be retained for at least the maximum of:
- destination's documented deduplication window;
- maximum retry and reconciliation horizon;
- maximum delayed-message / queue retention;
- legal or audit retention requirement;
- backup/restore replay horizon.

Where a destination has no bounded deduplication horizon, the system MUST retain a durable local tombstone indefinitely or classify the operation as manual-only. Expiration MUST NOT permit key reuse. Deletion requires a separately authorized retention policy and evidence that replay cannot recreate an effect.

### 1.5 Acceptance criteria

- Unique constraints enforce the tuple above under concurrent insert.
- Same key/same digest yields one logical operation under race.
- Same key/different digest is rejected and audited.
- New attempt preserves logical operation identity.
- Restore/replay cannot reuse operation IDs, keys, or fencing tokens.
- Property-based tests cover Unicode, null/omitted, decimal, time, array, and serialization edge cases.
- Schema migration and canonicalization versions are recorded with every operation.

Status: SPECIFIED HERE / NOT IMPLEMENTED / NOT TESTED.

## 2. AUD9-04 — retry, reconciliation and compensation matrix

### 2.1 Governing rule

No retry is allowed solely because a timeout, HTTP error, worker crash, lost response, lease expiry, or missing search result occurred. A retry decision requires an outcome class, a valid contract version, current reservation/fence, and authoritative evidence.

### 2.2 Outcome matrix

| Outcome | Automatic retry | Required action |
|---|---|---|
| CONFIRMED_COMMITTED | NO | Close attempt as committed; record destination evidence and readback |
| CONFIRMED_NO_EFFECT | CONDITIONAL | New attempt only if contract proves complete absence, idempotency scope remains valid, and current fence is acquired |
| PARTIAL_EFFECT | NO | Freeze operation; enter repair/compensation workflow with explicit owner |
| OUTCOME_UNKNOWN | NO | Reconcile using authoritative readback; keep dispatch blocked |
| CONFLICTING_EVIDENCE | NO | Quarantine; preserve all evidence; human/CEO decision |
| DESTINATION_UNAVAILABLE | NO | Preserve state; retry read-only reconciliation after bounded backoff; no effect dispatch |
| LOCAL_NOT_DISPATCHED_PROVEN | CONDITIONAL | May requeue only when durable outbox/dispatch boundary proves no authorization or transmission occurred |
| NON_IDEMPOTENT_MANUAL | NO | Manual execution under explicit per-operation approval and evidence capture |

### 2.3 Compensation

Compensation is a new, separately identified operation; it is not deletion of history or reversal by assumption. It MUST specify:
- compensates_operation_id;
- compensation operation type and destination;
- preconditions and reversibility;
- expected and forbidden side effects;
- owner and approval reference;
- idempotency key and fence;
- evidence of original effect and compensation result;
- reconciliation/readback;
- behavior if compensation is partial or unknown.

Compensation MUST NOT run automatically unless the contract explicitly marks it safe, reversible, idempotent, tested, and within approved policy. Otherwise route to manual decision. The system MUST preserve original effect and compensation as separate events.

### 2.4 Retry budget

Every destination contract MUST define max_attempts, retryable transport classes, backoff, jitter, total elapsed horizon, readback schedule, and stop conditions. Retry budget exhaustion transitions to RECONCILIATION_REQUIRED or MANUAL_INTERVENTION_REQUIRED; it never silently returns to READY.

### 2.5 Acceptance criteria

- Table-driven tests cover every outcome and boundary condition.
- OUTCOME_UNKNOWN and PARTIAL_EFFECT cannot dispatch a new effect.
- CONFIRMED_NO_EFFECT is impossible without a contract-specific proof object.
- Compensation requires a separate operation and approval where policy requires.
- Retry exhaustion produces a terminal escalation state with trace.

Status: SPECIFIED HERE / NOT IMPLEMENTED / NOT TESTED.

## 3. AUD9-05 — deterministic state machine

### 3.1 Entities and state separation

Task, Cycle, Attempt, Operation, Reservation, Dispatch, Effect, Verification, Reconciliation, and Compensation MUST have separate state machines or separately namespaced state fields. A single status field MUST NOT ambiguously represent all entities.

### 3.2 Operation lifecycle

Allowed high-level states:
- DRAFT
- VALIDATED
- AWAITING_APPROVAL
- APPROVED
- RESERVED
- READY_TO_DISPATCH
- DISPATCHING
- OUTCOME_UNKNOWN
- RECONCILIATION_REQUIRED
- CONFIRMED_COMMITTED
- CONFIRMED_NO_EFFECT
- PARTIAL_EFFECT
- CONFLICTING_EVIDENCE
- COMPENSATION_REQUIRED
- COMPENSATING
- COMPENSATED
- MANUAL_INTERVENTION_REQUIRED
- BLOCKED
- CANCELLED
- CLOSED

Terminality is explicit: CONFIRMED_COMMITTED, CONFIRMED_NO_EFFECT, COMPENSATED, CANCELLED, and CLOSED are terminal only for the relevant operation version; a new intent is a new operation. OUTCOME_UNKNOWN, PARTIAL_EFFECT, CONFLICTING_EVIDENCE and MANUAL_INTERVENTION_REQUIRED are not success states.

### 3.3 Guarded transitions

- DRAFT → VALIDATED: schema, scope, destination, intent digest and policy checks pass.
- VALIDATED → AWAITING_APPROVAL: policy requires CEO or delegated approval.
- AWAITING_APPROVAL → APPROVED: signed/attributed approval record matches operation digest, scope, expiry and policy version.
- APPROVED → RESERVED: atomic reservation acquisition and fresh fencing token.
- RESERVED → READY_TO_DISPATCH: contract exists, identity/permission gates pass, approval remains valid, destination capability supports selected execution mode.
- READY_TO_DISPATCH → DISPATCHING: durable dispatch intent and outbox commit; current fence verified at dispatch boundary.
- DISPATCHING → CONFIRMED_COMMITTED: authoritative positive readback or destination response plus required verification.
- DISPATCHING → OUTCOME_UNKNOWN: timeout, lost response, worker failure after possible dispatch, or ambiguous result.
- OUTCOME_UNKNOWN → RECONCILIATION_REQUIRED: durable escalation; no effect retry.
- RECONCILIATION_REQUIRED → CONFIRMED_COMMITTED / CONFIRMED_NO_EFFECT / PARTIAL_EFFECT / CONFLICTING_EVIDENCE: only via contract-valid evidence and verifier.
- PARTIAL_EFFECT → COMPENSATION_REQUIRED or MANUAL_INTERVENTION_REQUIRED: explicit repair decision.
- COMPENSATION_REQUIRED → COMPENSATING: approved compensation operation, fresh reservation/fence.
- COMPENSATING → COMPENSATED: authoritative compensation readback.
- Any nonterminal → BLOCKED: permission, integrity, policy, fence or evidence failure.
- BLOCKED → prior safe state only after cause is corrected and revalidated; never restore READY by operator override alone.

### 3.4 Global invariants

- STARTING or RESERVED alone never authorizes an external effect.
- No dispatch without current approval, valid contract, permission and fence.
- A stale fence is rejected at the effect boundary.
- Uncertain authority, partition, stale read, or unavailable destination fails closed.
- State transitions are append-only events; material correction is a compensating event, not destructive rewrite.
- Reconciliation evidence binds to operation_id, attempt_id, destination_id, contract_version, and observation time.
- Concurrent state changes use optimistic version/compare-and-set or equivalent atomic transition control.
- No actor may bypass state guards via UI/API.

### 3.5 Acceptance criteria

- Model-based tests exercise every transition and forbidden transition.
- Concurrency tests race approval expiry, reservation takeover, dispatch, cancellation, and reconciliation.
- Illegal transitions are rejected and produce audit events.
- Restart/replay reproduces identical state from append-only events.
- State version increments atomically and stale writes fail.

Status: SPECIFIED HERE / NOT IMPLEMENTED / NOT TESTED.

## 4. AUD9-06 — conformance test catalogue and evidence oracles

### 4.1 Test layers

1. Pure model tests: deterministic state transitions and invariants.
2. Database integration tests: unique constraints, transaction isolation, CAS, outbox atomicity.
3. Worker/queue tests: duplicate delivery, delayed delivery, crash windows and reclaim.
4. Destination adapter tests: idempotency, readback, pagination, consistency and error semantics.
5. Fault-injection tests: network partition, clock skew, stale worker, process kill, DB failover, backup restore.
6. Security tests: tenant isolation, least privilege, secret redaction, authorization bypass and replay.
7. End-to-end tests: only in explicitly authorized non-production environment with test destinations and no real financial/legal/customer effects.

### 4.2 Required scenario set

Retain AC-01..AC-22 from the P0 conformance harness and add:
- AC-23: same idempotency key with semantically identical canonical intent deduplicates across retries;
- AC-24: same key with changed canonical intent is rejected;
- AC-25: key retention/tombstone prevents reuse after expiry and restore;
- AC-26: concurrent outbox commit and worker crash never loses an authorized dispatch;
- AC-27: unauthorized or expired approval blocks dispatch even with valid lease;
- AC-28: contract version change during in-flight operation triggers deterministic policy;
- AC-29: pagination gaps/tombstones/visibility window prevent false CONFIRMED_NO_EFFECT;
- AC-30: partial multi-step destination effect cannot be retried as a full operation;
- AC-31: compensation is distinct, separately approved and independently read back;
- AC-32: replayed evidence with wrong operation/attempt/contract binding is rejected;
- AC-33: retention deletion is blocked while retry/replay horizon remains open;
- AC-34: event ordering and correlation survive duplicate, delayed and out-of-order delivery.

### 4.3 Evidence envelope

Every test run MUST record:
- run_id, timestamp, actor, environment, branch, commit SHA;
- engine/version, schema migration hash, adapter build hash;
- destination contract version and test fixture identity;
- scenario ID, expected assertion, observed result, logs and readback refs;
- evidence SHA-256 and immutable storage reference;
- independent reviewer identity and review result, when a real independent reviewer exists.

A self-declared reviewer field is not proof of independence. A hash is not proof of source authenticity. The conformance harness in the P0 branch explicitly reports evidence as NOT_VERIFIED / attestation-only. This design does not upgrade its claims.

### 4.4 Release gates

- 100% of mandatory scenarios PASS in the authorized target environment.
- No INCONCLUSIVE or NOT_RUN mandatory scenario.
- All evidence sources are independently retrievable and digest-verified.
- No open P0 or high-severity finding for the release scope.
- Review and CEO acceptance recorded for residual risks.
- CI must run the same reproducible suite against the exact commit intended for merge/release.

Status: TEST PLAN SPECIFIED / TESTS NOT RUN AGAINST DURABLE INFRASTRUCTURE.

## 5. AUD9-07 — operation risk classification and execution mode

### 5.1 Risk dimensions

Every operation MUST be scored on:
- reversibility (reversible / partially reversible / irreversible);
- criticality (low / moderate / high / critical);
- external impact (internal / vendor / customer / financial / legal / public);
- data sensitivity (public / internal / confidential / personal / regulated);
- idempotency and destination deduplication (proven / limited / absent / unknown);
- fencing enforcement (proven / partial / absent / unknown);
- blast radius (single record / bounded batch / broad population);
- evidence quality and readback completeness;
- privilege level and credential scope.

Unknown values MUST increase the risk class; they MUST NOT default to low risk.

### 5.2 Execution classes

- E0 OBSERVE: read-only, no external mutation.
- E1 INTERNAL_REVERSIBLE: reversible internal changes with durable audit and rollback.
- E2 EXTERNAL_BOUNDED: bounded external mutation with verified idempotency, readback and explicit approval.
- E3 HIGH_IMPACT: financial, legal, personal-data, customer-impacting, public, bulk, irreversible or privileged action; explicit CEO approval and additional controls.
- E4 MANUAL_ONLY: destination cannot prove idempotency/fencing/readback, or outcome ambiguity cannot be safely resolved.

Classification is operation-specific, not connector-specific. A connector may support both E0 and E4 operations depending on method and destination behavior.

### 5.3 Conservative defaults

- Missing contract/owner/identity/readback → E4 MANUAL_ONLY and BLOCKED for automated dispatch.
- No destination fencing and no durable deduplication → E4.
- Irreversible or financial effect → E3 at minimum.
- Broad/bulk action or regulated/personal data → E3 at minimum.
- Unknown classification dimension → elevate one class or E4 until evidence resolves it.

### 5.4 Acceptance criteria

- Every operation type maps to an execution class with rationale and evidence.
- Policy engine denies an operation when mandatory dimensions are UNKNOWN.
- E3 requires scoped CEO approval with amount/target/population/time limit where applicable.
- E4 cannot be dispatched by automation.
- Reclassification is versioned and does not retroactively loosen an in-flight operation.

Status: POLICY SPECIFIED / POLICY ENGINE NOT IMPLEMENTED.

## 6. AUD9-08 — event contracts, observability, retention and replay

### 6.1 Event envelope

Every event MUST include:
- event_id (globally unique);
- event_type and schema_version;
- occurred_at and recorded_at (UTC);
- tenant_id, project_id, workflow_id, task_id;
- cycle_id, attempt_id, operation_id, dispatch_id where applicable;
- trace_id and causation_id;
- actor_id, actor_type and service identity;
- destination_id, operation_type and contract_version where applicable;
- prior_state, new_state and state_version;
- approval_ref, policy_version, reservation_scope_id and fencing_token where applicable;
- evidence_refs, payload_digest, outcome_class and error_class;
- data_classification and redaction_profile.

Sensitive payloads, secrets, tokens and personal data MUST NOT be placed in general event bodies. Store references to controlled evidence objects, with access policy and retention.

### 6.2 Ordering and idempotent ingestion

Events MUST be append-only and idempotently ingested by event_id. Per-operation ordering MUST be represented by a monotonic state_version or sequence allocated by the authoritative store; wall-clock timestamps alone do not establish causal order. Consumers MUST tolerate duplicates and out-of-order delivery, detect gaps, and quarantine inconsistent sequences.

### 6.3 Replay

Replay MUST be separated into:
- projection rebuild (read-only reconstruction);
- test replay (isolated fixture environment);
- effect replay (external mutation, prohibited by default).

Projection rebuild MUST NOT invoke destination adapters. Effect replay requires a new explicit approval, fresh operation identity, current contract, permissions, and fresh reservation/fence. A replayed event MUST never silently become a new dispatch.

### 6.4 Retention and integrity

Retention is policy-driven by data class and legal requirement. Event deletion or redaction MUST preserve a non-sensitive integrity tombstone and audit reason. Evidence references must remain retrievable for the full operational, dispute, and replay horizon. Clock source, UTC handling, time synchronization uncertainty and drift alarms MUST be documented.

### 6.5 Required telemetry

- queue depth, oldest message age, delivery attempts;
- reservation contention, lease age, fencing rejection count;
- stale worker attempts, dispatch authorization/denial;
- outbox lag, unknown outcomes, reconciliation age;
- destination readback latency and consistency-window violations;
- idempotency conflict and duplicate suppression;
- policy/approval denials;
- event ingestion lag, gap detection and replay counts;
- manual intervention backlog and aging.

Metrics MUST not expose secrets or personal identifiers. Alerts need severity, owner, runbook, escalation and suppression rules.

### 6.6 Acceptance criteria

- Duplicate and out-of-order events do not corrupt projections.
- Causal ordering is reconstructed using state_version/causation_id.
- Projection replay has zero external adapter calls.
- Event gaps, retention expiry and digest mismatch raise auditable incidents.
- Telemetry and logs redact secrets and sensitive data.
- Restore/replay tests preserve audit chronology and do not trigger side effects.

Status: EVENT DESIGN SPECIFIED / OBSERVABILITY RUNTIME NOT IMPLEMENTED.

## 7. Cross-finding dependency graph

- AUD9-03 is prerequisite for reliable idempotency, reservation, event correlation and replay.
- AUD9-04 depends on AUD9-02 contract semantics and AUD9-05 states.
- AUD9-05 depends on AUD9-01 authority/fencing and AUD9-02 destination outcomes.
- AUD9-06 validates AUD9-01..05 and AUD9-07..08; it cannot prove runtime without target infrastructure.
- AUD9-07 supplies policy gates for all dispatch and compensation paths.
- AUD9-08 supplies event provenance and operational evidence for all other findings.

## 8. Open decisions for CEO (not silently inferred)

1. Ratify this architecture-neutral normative specification or request amendments.
2. Choose the first real destination + operation scope for AUD9-02.
3. Set the budget ceiling and whether any paid infrastructure evaluation/provisioning is allowed.
4. After comparative evaluation, choose database/engine/provider/region.
5. Define which execution classes may ever be automated in the first release.
6. Define operational retention/RPO/RTO targets after business impact analysis.

## 9. Exit criteria

AUD9-03..08 may be closed individually only after:
- normative specification is ratified;
- implementation exists on a controlled branch/release;
- required tests run against the actual target components;
- evidence is retrievable and bound to exact commit/config/contract;
- independent review is performed when a reviewer role is appointed;
- CEO accepts residual risk and authorizes the release scope.

No document-only completion may be represented as technical closure.

## 10. Current disposition

| Finding | Specification | Implementation | Tests | Status |
|---|---|---|---|---|
| AUD9-03 | This document | NOT IMPLEMENTED | NOT RUN | OPEN / HIGH |
| AUD9-04 | This document | NOT IMPLEMENTED | NOT RUN | OPEN / HIGH |
| AUD9-05 | This document | NOT IMPLEMENTED | NOT RUN | OPEN / HIGH |
| AUD9-06 | Test plan in this document | NOT IMPLEMENTED | NOT RUN on durable target | OPEN / HIGH |
| AUD9-07 | This document | NOT IMPLEMENTED | NOT RUN | OPEN / MEDIUM |
| AUD9-08 | This document | NOT IMPLEMENTED | NOT RUN | OPEN / MEDIUM |

The existing P0 reference harness remains a separate experimental artifact. Its local test snapshots are not integrated CI, durable-infrastructure conformance, or destination verification.

## 11. Change control

Any change to key scope, canonicalization, state transitions, retry rules, execution classes, event schema, retention or exit criteria requires a versioned change record and regression against affected scenarios. Never overwrite the source audit or historical contract snapshots.
