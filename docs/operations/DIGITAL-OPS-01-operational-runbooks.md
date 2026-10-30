# DIGITAL-OPS-01 — Operational Runbooks v0.1

- Status: RUNBOOK DRAFT — NOT HOMOLOGATED — NO PRODUCTION USE
- Date: 2026-10-30
- Scope: AIO Hub reservation, lease, fencing, dispatch, recovery and reconciliation operations.
- Authority: instructions define proposed safe behavior only; no live execution is authorized.

## RB-01 — Acquire, renew and release reservation

### Preconditions
- An approved logical operation exists and its required permission is current.
- The authoritative coordination service is healthy.
- The engine-specific transaction and clock policy have been ratified in ADR-001.
- The actor has an attributable identity and operation correlation ID.

### Procedure
1. Submit acquisition with a stable request/idempotency key.
2. Authority validates resource/scope eligibility and current ownership in one atomic transaction.
3. Authority assigns a strictly increasing fencing epoch and commits owner, reservation, lease and version.
4. Return ownership only after durable commit confirmation.
5. For renewal, compare current owner, reservation ID, epoch and version; reject stale or competing renewal.
6. For release, conditionally release only the exact current owner/reservation/epoch; append immutable history.
7. Record trace for request, commit result, epoch, actor and timestamps.

### Stop conditions
- Commit result ambiguous; authority unavailable; clock uncertain; duplicate key with conflicting payload; epoch monotonicity not proven.
- On stop, grant no new authority and dispatch nothing.

### Evidence
Request ID, resource/scope, actor, previous/current epoch, commit result, lease times, transaction reference and trace correlation.

## RB-02 — Lease expiry and stale-worker containment

1. Treat expiry observed by a worker as a stop signal, not permission for takeover.
2. Only the authority may confirm expiry and commit a new owner/epoch.
3. Dispatcher revalidates current owner and epoch immediately before the protected side-effect boundary.
4. Reject any stale epoch at the protected boundary.
5. If the destination cannot enforce fencing or equivalent idempotency, keep autonomous dispatch disabled for that path.
6. Record stale-worker detection, rejection and containment action.

Never rely solely on process termination, local timers or queue ordering to contain a stale worker.

## RB-03 — OUTCOME_UNKNOWN / RECONCILIATION_REQUIRED

### Trigger
A dispatch may have crossed the external boundary, but authoritative outcome proof is missing, incomplete or conflicting.

### Immediate actions
1. Persist state OUTCOME_UNKNOWN / RECONCILIATION_REQUIRED.
2. Freeze automatic retries, replay, duplicate operation creation and closure.
3. Preserve operation ID, event ID, attempt ID, payload hash, destination, send-start timestamp and response/error.
4. Escalate to the authorized destination owner and OPS; include Security/Risk for suspected misuse or conflicting evidence.
5. Obtain destination-specific readback under the approved AUD9-02 DestinationContract.
6. Classify only as CONFIRMED_COMMITTED, CONFIRMED_NO_EFFECT, PARTIAL_EFFECT or CONFLICTING_EVIDENCE, with evidence and reviewer.
7. For partial effect, use only an explicitly approved compensation procedure; never replay the full operation by default.
8. Close reconciliation only with authoritative source, query scope, visibility window, timestamp and reviewer.

### Prohibited
- Treat timeout, 5xx, lost response, worker death, lease expiry or queue redelivery as proof of no effect.
- Retry because an operation “probably failed”.
- Mark success from local dispatch logs alone.

## RB-04 — Authority-store outage / partition

1. Stop new acquisition, renewal decisions that cannot be confirmed, and all dispatch.
2. Workers must not continue with cached authority.
3. Keep outbox events durable and blocked.
4. Record outage start, affected scope, last confirmed epoch and in-flight operation IDs.
5. Restore authoritative service and verify consistency/quorum.
6. Reconcile every ambiguous transaction and dispatch attempt.
7. Confirm epoch monotonicity and invalidate stale workers.
8. Resume only after CTO + OPS + Security/Risk review of evidence and explicit authorized restart.

## RB-05 — Failover and regional recovery

1. Declare incident and suspend dispatch before/while authority is uncertain.
2. Determine actual failover/restore point and possible lost acknowledged commits.
3. Reconcile acquisition commits, outbox entries and dispatch attempts across the recovery point.
4. Prove no previously issued fencing epoch can be reused.
5. Execute a recovery barrier: invalidate all pre-failure workers and establish a strictly newer authority generation.
6. Reconcile all in-flight external operations through AUD9-02 contracts.
7. Verify backup/PITR integrity and trace continuity.
8. OPS prepares evidence; CTO validates technical invariants; Security/Risk reviews trust boundaries.
9. CEO approval is required for reserved high-impact decisions and production restart as defined by governance.
10. Resume only after all restart conditions are satisfied and recorded.

If any epoch, side effect, commit or destination outcome is uncertain, remain fail-closed.

## RB-06 — Backup restore / point-in-time recovery

1. Keep dispatch disabled before restore.
2. Record backup ID, timestamp, restore point, source region and integrity evidence.
3. Restore into isolated recovery environment first.
4. Compare restored authority, history, outbox, attempts and trace with independent evidence of epochs already issued.
5. Establish a non-reusable epoch strategy or recovery barrier before any worker can resume.
6. Invalidate all old workers/tokens and verify stale rejection.
7. Reconcile operations created or dispatched after the restore point.
8. Obtain required technical and operational reviews.
9. Do not promote restored state to active dispatch authority until evidence is accepted.

## RB-07 — Duplicate request / queue redelivery

1. Resolve by stable operation ID and payload hash.
2. Same operation ID + same hash: return existing state; do not create another effect.
3. Same operation ID + different hash: reject and escalate.
4. Revalidate current authority, permission and destination contract before any dispatch.
5. Queue delivery count or message ordering never authorizes a side effect.

## RB-08 — Manual intervention and emergency stop

1. Stop affected dispatch path and preserve current state.
2. Identify incident commander/authorized operator and record authority.
3. Capture before-state, reason, affected operation IDs, proposed action and expected side effects.
4. Obtain required CEO/role approval for reserved actions; no blanket approval inferred.
5. Apply least-privilege, time-bounded change with dual review for authority/fencing repairs.
6. Capture after-state, logs, actor, timestamps and change reference.
7. Reconcile all affected operations; close only after independent review.
8. Remove temporary privileges and confirm they are revoked.

## RB-09 — Execution Trace gap

1. Detect missing sequence/correlation IDs or unavailable trace sink.
2. Preserve durable source records; do not fabricate missing events.
3. Pause high-impact dispatch if the audit trail cannot be retained.
4. Reconstruct from authoritative transaction/outbox/attempt records.
5. Mark reconstructed events as reconstructed, with source and confidence.
6. OPS and Security/Risk review gaps before restart.

## RB-10 — Restart authorization checklist

Restart is prohibited until all applicable items are evidenced:
- [ ] Authoritative store healthy and consistency/quorum confirmed.
- [ ] No unresolved ambiguous commit affecting ownership.
- [ ] Fencing epoch monotonicity proven; old workers invalidated.
- [ ] Permissions and secrets current and verified.
- [ ] Outbox and dispatch attempts reconciled.
- [ ] Destination outcomes resolved under AUD9-02 contracts.
- [ ] Trace continuity/gaps documented.
- [ ] Required CTO, OPS and Security/Risk reviews recorded.
- [ ] Required CEO approval obtained for reserved production restart.
- [ ] Restart scope, operator, time and rollback/stop conditions recorded.

## Limitations

These runbooks are proposals for review. They have not been exercised in a test environment, are not approved for production, and depend on engine-specific ADR-001 decisions and destination-specific AUD9-02 contracts.
