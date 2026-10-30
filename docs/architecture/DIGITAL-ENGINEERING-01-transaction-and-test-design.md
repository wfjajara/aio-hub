# DIGITAL-ENGINEERING-01 — Transaction, Data Model and Test Oracle Design v0.1

- Status: DOCUMENTARY DESIGN DRAFT — NOT IMPLEMENTED — CTO REVIEW REQUIRED
- Date: 2026-10-30
- Scope: AIO Hub / AUD9-01 reservation authority, atomic acquisition, lease/fencing, outbox and dispatch boundary.
- Exclusion: AUD9-02 DestinationContracts remain independent and are not satisfied by this design.
- Authority: this artifact does not select a database/provider/region, ratify ADR-001, authorize live testing, spending, integration, migration, deployment or production.

## 1. Design objectives and invariants

The implementation must preserve these invariants independent of the eventual engine:

1. At most one current reservation owner exists for a protected resource and reservation scope.
2. Acquisition and ownership transition are committed atomically by one authoritative transactional mechanism.
3. Every ownership generation has a strictly increasing fencing value within the authority domain; restore/failover must never resurrect an earlier value.
4. A worker's local belief or unexpired local timer is not authority. The protected resource/dispatcher must enforce the current fencing generation.
5. A dispatch intent is durable before an external side effect can be attempted.
6. A dispatch attempt is never repeated merely because its response is missing or timed out.
7. Unknown or conflicting outcomes fail closed and enter reconciliation.
8. Every state transition is attributable, ordered, and traceable.

## 2. Logical data model (engine-neutral proposal)

| Record | Purpose | Key fields / constraints |
|---|---|---|
| resource_authority | Current authority for one resource/scope | resource_id, scope_id, owner_id, reservation_id, fencing_epoch, lease_expires_at, version; unique(resource_id, scope_id); monotonic epoch |
| reservation_history | Append-only ownership history | reservation_id, resource_id, owner_id, fencing_epoch, acquired_at, expires_at, released_at, terminal_state |
| operation_intent | Requested logical operation | operation_id, resource_id, reservation_id, owner_id, fencing_epoch, operation_type, payload_hash, state; unique operation_id |
| outbox_event | Durable dispatch intent | event_id, operation_id, destination_id, operation_type, payload_ref/hash, state, created_at; unique event_id and uniqueness policy for operation intent |
| dispatch_attempt | Immutable attempt record | attempt_id, event_id, attempt_number, started_at, outcome_class, response_ref, completed_at; no automatic retry for unknown outcome |
| execution_trace | Audit/event lineage | trace_id, correlation_id, event_type, actor, authority_epoch, timestamp, evidence_ref, payload_hash |

All names are logical placeholders. Physical schema, types, indexes, isolation level, retention and partitioning are engine-specific and remain undecided until ADR-001 is ratified.

## 3. Transaction boundaries

### T1 — Acquire or renew authority

- Read/lock or conditionally compare the current resource_authority row under the selected engine's proven concurrency semantics.
- Verify the resource is eligible and any prior lease is expired/released according to an authoritative clock policy.
- Allocate a fencing_epoch strictly greater than every epoch previously issued for that authority domain.
- Write owner, reservation_id, epoch, lease and version in one atomic commit.
- Append reservation_history and trace evidence in the same transaction where feasible.
- Return authority only after durable commit is confirmed.
- If commit outcome is ambiguous, do not issue authority; reconcile by authoritative readback.

### T2 — Create operation and durable dispatch intent

- Validate current owner, reservation_id and fencing_epoch against resource_authority.
- Insert operation_intent and outbox_event atomically.
- Reject duplicate operation_id or a conflicting payload hash.
- Commit before a dispatcher can observe the event.
- A duplicate request returns the existing operation state; it does not create a second intent.

### T3 — Dispatch claim and boundary validation

- Dispatcher claims a pending outbox event with a durable claim/lease and records a dispatch_attempt.
- Immediately before dispatch, re-read authoritative ownership and validate reservation_id, owner_id, fencing_epoch, operation state and applicable permission.
- The protected destination must enforce fencing/idempotency where supported. A local check alone cannot prevent a race after the check.
- If destination enforcement is unavailable or unproven, classify the path as unsafe for autonomous dispatch and keep it blocked.
- Persist dispatch-start evidence before crossing the external side-effect boundary.

### T4 — Record outcome and reconcile

- Record authoritative positive/negative evidence and its source, time, scope and validity.
- CONFIRMED_COMMITTED only with authoritative positive proof.
- CONFIRMED_NO_EFFECT only when the destination contract proves complete absence across the relevant visibility window and effect surface.
- PARTIAL_EFFECT requires manual/contracted compensation handling; never replay the full operation automatically.
- OUTCOME_UNKNOWN and CONFLICTING_EVIDENCE block automatic retry and require reconciliation.
- Never infer no-effect from timeout, transport error, HTTP error, worker death or lease expiry alone.

## 4. Fencing and recovery requirements

- Fencing epoch must be monotonic across concurrent acquisition, process restart, failover, backup restore, point-in-time recovery and replay.
- A restored database snapshot cannot be the sole source of truth for epoch monotonicity unless the recovery protocol proves no previously issued epoch can be reused.
- Candidate approaches (not selected): non-rollback authority generation outside the restored data plane; externally anchored generation; recovery barrier that invalidates all prior workers and advances epoch before dispatch is re-enabled.
- Each approach requires engine/provider-specific failure analysis and proof.
- During uncertainty about authority/quorum/epoch, dispatch is disabled.
- Lease expiry permits takeover only after authoritative transaction confirms the transition; wall-clock expiry observed by a worker is insufficient.

## 5. Failure matrix — required test scenarios

| Scenario | Expected safe behavior | Required evidence |
|---|---|---|
| Two workers acquire simultaneously | Exactly one current owner; distinct serialized result | Concurrent test and database trace |
| Crash before T1 commit | No authority granted | Transaction log/readback |
| Crash after T1 commit before response | Reconcile; do not mint second ownership blindly | Durable readback and idempotent request test |
| Old worker resumes after takeover | Old epoch rejected at protected boundary | Stale-worker rejection proof |
| Crash between operation and outbox writes | Both commit or neither | Atomicity test |
| Dispatcher crashes before external send | Pending intent can be safely resumed under contract | Crash injection and trace |
| Dispatcher crashes after send before response | OUTCOME_UNKNOWN; no blind retry | Attempt log and reconciliation proof |
| Network partition / authority unavailable | Fail closed; no dispatch | Fault-injection test |
| Failover during lease/epoch transition | No epoch reuse or dual authority | Failover test with monotonicity evidence |
| Restore to older backup | Dispatch remains disabled until recovery barrier and epoch safety proof | Restore/replay test |
| Destination readback incomplete | OUTCOME_UNKNOWN / RECONCILIATION_REQUIRED | Contract test; AUD9-02 owner evidence |
| Conflicting source evidence | Block and escalate | Reconciliation test and audit trace |

## 6. Deterministic test oracles

- O1 Exclusivity: for every resource/scope and instant, count(current owners) <= 1.
- O2 Monotonicity: every newly issued fencing_epoch is greater than every previously issued epoch in the same authority domain, including after restore.
- O3 Stale rejection: any request carrying an epoch lower than the current protected epoch is rejected before side effect.
- O4 Atomic intent: operation_intent and outbox_event are both durable or neither is.
- O5 Idempotent logical request: same operation_id and same payload hash map to one operation; same ID with different hash is rejected and escalated.
- O6 Dispatch authorization: no dispatch without a current authoritative reservation, valid epoch and explicit operation permission.
- O7 Unknown-outcome safety: missing/ambiguous response never transitions to CONFIRMED_NO_EFFECT and never triggers automatic retry.
- O8 Trace completeness: every state transition and dispatch boundary has correlation, actor, timestamp, epoch and evidence reference.
- O9 Recovery safety: failover/restore cannot re-enable dispatch until authority generation and stale-worker rejection are proven.

## 7. Required implementation test harness

The future test harness must support deterministic barriers for concurrency, crash injection at every transaction boundary, network partition simulation, controlled clock behavior, stale-worker resumption, backup/restore rehearsal, destination readback fixtures, and machine-readable result artifacts. Tests must run in an isolated, non-production environment only after separate authorization.

## 8. Open decisions and dependencies

- ADR-001 must select engine/version, isolation semantics, authoritative clock policy, durable commit semantics, backup/restore model and epoch strategy.
- DIGITAL-CTO-01 must resolve workload, geography/residency, availability objectives, RPO/RTO, provider candidates and cost assumptions.
- DIGITAL-OPS-01 must review lease lifecycle, recovery, reconciliation, runbooks and operator intervention.
- DIGITAL-SECURITY-01 must review identity, permission boundaries, secrets, network isolation and fail-closed behavior.
- AUD9-02 must provide concrete DestinationContracts for each destination/operation, including idempotency and authoritative readback.
- CEO ratification and separate implementation/test authorizations remain reserved.

## 9. Current disposition

This is a proposed logical design and test-oracle baseline only. It is not a CTO sign-off, not a ratified ADR, not a physical schema, and not proof of runtime behavior. No code, database, queue, worker, dispatcher, fixture, test or infrastructure was implemented or executed by this document. AUD9-01 remains OPEN/BLOCKER; AUD9-02 remains independently OPEN.
