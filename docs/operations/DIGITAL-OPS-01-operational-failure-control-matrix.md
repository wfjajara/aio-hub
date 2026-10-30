# DIGITAL-OPS-01 — Operational Failure & Control Matrix v0.1

- Status: OPERATIONAL REVIEW DRAFT — COO/OPS REVIEW REQUIRED — NOT HOMOLOGATED
- Date: 2026-10-30
- Scope: AIO Hub / AUD9-01 operational readiness. AUD9-02 destination contracts remain independent.
- Authority: documentary controls only; no runtime, test, live operation, spend, deployment or production authorization.

## Severity convention

- P0: potential duplicate/unauthorized external effect, dual ownership, fencing bypass, irreversible data loss or unsafe recovery.
- P1: coordination unavailable, recovery cannot be proven, or trace/reconciliation integrity materially impaired.
- P2: bounded degradation or manual intervention with no known unsafe external effect.
- P3: documentation/telemetry/maintenance issue without immediate safety impact.

## Failure matrix

| ID | Scenario / severity | Detection signal | Immediate safe response | Recovery / restart condition | Required evidence |
|---|---|---|---|---|---|
| OPS-F01 | Concurrent reservation acquisition — P0 | conflicting owner/epoch or uniqueness conflict | fail closed; do not dispatch either ambiguous claimant | authoritative transaction confirms one owner and unique current epoch | concurrency proof, transaction log, readback |
| OPS-F02 | Lease expires while worker still runs — P0 | lease deadline passed; worker heartbeat continues | worker must stop; dispatcher rejects stale epoch | new owner committed atomically; protected boundary confirms higher epoch | lease transition and stale-worker rejection |
| OPS-F03 | Renewal races with takeover — P0 | competing renewal/acquire decisions | serialize through authority; block dispatch until resolved | one committed state/version; loser receives rejection | race test, commit evidence |
| OPS-F04 | Worker crashes before acquire commit — P2 | no confirmed durable commit | grant no authority; do not infer ownership | retry logical acquisition only after authoritative readback proves no commit | transaction/readback evidence |
| OPS-F05 | Worker crashes after acquire commit before response — P1 | client outcome ambiguous | no second acquisition based on timeout; query by idempotency/correlation key | authoritative readback resolves owner and epoch | request ID, durable state, trace |
| OPS-F06 | Old worker resumes after takeover — P0 | lower fencing epoch reaches protected boundary | reject before side effect; isolate worker if needed | prove resource/dispatcher enforces current epoch | stale-worker test and rejection log |
| OPS-F07 | Clock drift / clock source unavailable — P1 | clock health threshold breached or inconsistent lease view | do not use worker clock as authority; suspend takeover/dispatch if authoritative time uncertain | approved authoritative clock policy healthy and state reconciled | clock policy, telemetry, recovery record |
| OPS-F08 | Authority store/quorum unavailable — P0 | transaction unavailable, quorum loss, uncertain commit | fail closed; no new ownership or dispatch | quorum restored; ambiguous commits reconciled; fencing epoch safe | provider/engine failure evidence |
| OPS-F09 | Network partition isolates worker — P0 | worker cannot validate current owner/epoch | worker stops; no offline dispatch | connectivity restored and authority revalidated; stale epoch rejected | partition test and trace |
| OPS-F10 | Crash between operation intent and outbox write — P0 | one record missing or inconsistent | do not dispatch partial state | transaction proves both durable or neither; repair only through audited reconciliation | atomicity test, DB trace |
| OPS-F11 | Duplicate request / replay — P0 | repeated operation_id or same key with conflicting payload hash | return existing operation for identical payload; reject conflicting payload | authoritative idempotency record reconciled | duplicate/replay test |
| OPS-F12 | Dispatcher crashes before send — P1 | durable dispatch claim but no send-start evidence | keep event pending/claimed; do not assume delivery | safe claim expiry and fresh authority validation | claim history and trace |
| OPS-F13 | Dispatcher crashes after send before response — P0 | send-start exists, outcome absent | set OUTCOME_UNKNOWN; freeze automatic retry | destination-specific authoritative readback per AUD9-02 | send evidence, readback, reconciliation record |
| OPS-F14 | Destination returns timeout/5xx — P0 | transport response without authoritative effect status | OUTCOME_UNKNOWN; no blind retry | destination contract establishes committed/no-effect/partial outcome | DestinationContract and evidence |
| OPS-F15 | Partial external effect — P0 | destination confirms subset or partial completion | block replay; escalate for controlled compensation | documented compensation plan and owner authorization | partial-effect proof and approved resolution |
| OPS-F16 | Conflicting destination readbacks — P0 | inconsistent source/time/status evidence | quarantine operation; no retry or closure | source precedence and reconciliation decision documented | evidence set, reviewer, decision |
| OPS-F17 | Backup restore rolls fencing epoch backward — P0 | restored epoch lower than previously issued value or cannot prove monotonicity | keep all dispatch disabled; invalidate prior workers | recovery barrier advances/anchors epoch and proves stale rejection | restore rehearsal, epoch proof |
| OPS-F18 | Regional failure / failover — P0 | region unavailable or DB role changes | pause dispatch; do not assume standby preserves all authority invariants | authority/quorum restored; epoch and in-flight operations reconciled | failover evidence, RPO/RTO result |
| OPS-F19 | Trace/log pipeline unavailable — P1 | missing correlation/event sequence | pause high-impact dispatch if evidence cannot be retained; preserve durable local outbox/trace | trace pipeline restored and gap reconciled from durable source | trace gap report and reconciliation |
| OPS-F20 | Permission revoked during queued operation — P0 | permission version/state changed before dispatch | dispatcher rechecks permission and blocks | fresh explicit authorization and valid reservation | permission audit and dispatcher decision |
| OPS-F21 | Secret/key compromise or suspected misuse — P0 | alert, anomalous use, unauthorized actor | revoke/isolate per incident process; freeze affected dispatch | incident contained, credentials rotated, access revalidated | incident log, key rotation evidence |
| OPS-F22 | Operator manually edits authority state — P0 | out-of-band mutation or audit mismatch | freeze dispatch; preserve logs; do not overwrite history | controlled repair reviewed by CTO + Security/Risk + OPS | before/after evidence, approval, trace |
| OPS-F23 | Queue redelivery / message reordering — P1 | repeated or out-of-order event | treat queue as delivery mechanism, not authority; revalidate operation state and epoch | idempotent consumer and authoritative state verified | redelivery/reordering test |
| OPS-F24 | Runbook unavailable / no authorized operator — P1 | no accountable on-call or approved procedure | keep affected capability disabled; escalate to CEO | named authorized operator and tested runbook | rota/role authorization and exercise evidence |

## Cross-cutting operational rules

1. A queue, worker memory, lease timer, HTTP status or log message is never the sole authority for ownership or external outcome.
2. No retry after a dispatch may have occurred unless the applicable DestinationContract explicitly proves retry safety.
3. Unknown and conflicting outcomes are durable blocked states, not transient errors.
4. Manual intervention must be attributable, least-privilege, time-bounded, and leave before/after evidence.
5. Recovery must preserve fencing monotonicity and invalidate stale workers before dispatch resumes.
6. Any loss of authority, permission, traceability, or destination proof fails closed.
7. AUD9-02 contracts are required per destination and operation; this matrix does not substitute for them.

## Current evidence status

All scenarios above are identified as required controls and future verification cases. No live failure injection, backup restore, failover, dispatch, destination readback or runtime test was executed for this artifact. COO/OPS, CTO and Security/Risk review remains pending.
