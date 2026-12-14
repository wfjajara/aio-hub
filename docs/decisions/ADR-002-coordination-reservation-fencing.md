# ADR-002 — Coordination Authority, Reservations, Fencing and Dispatch

- **Project:** AIO Hub / AIO Digital Office
- **Status:** RATIFIED — CEO approved 2026-12-13 (implementation still requires separate authorization; ratification does not authorize deploy/spend/live operations)
- **Version:** 1.0
- **Date:** 2026-10-30
- **Ratified:** 2026-12-13 by CEO (owner) in the approved-pendencies cycle — see `docs/reports/2026-12-13-pendencias-aprovadas.md`
- **Decision owner:** CTO (role assignment; acceptance not yet evidenced)
- **Required reviewers:** Senior Software Engineer / Full Stack, OPS, Central Orchestrator, Security/Risk
- **Related blocker:** AUD9-01
- **Related independent blocker:** AUD9-02 (separate workstream; not resolved by this ADR)

> This document is a structured technical proposal for review. It is not a ratified architecture decision and does not authorize implementation, paid services, integrations, tests against live systems, migration, deployment, or production operation.

> **Ratification addendum (2026-12-13):** the CEO (owner) ratified this ADR as v1.0 on 2026-12-13 (see header). The sentence above is preserved as the original proposal framing; ratification of the decision does **not** by itself authorize implementation, wiring, deployment, spend or live operations — those still require separate authorization.

## 1. Decision to be made

Select and prove the concrete coordination authority that grants one valid reservation for a task/cycle, issues monotonic fencing tokens, and prevents stale workers from dispatching effects after losing ownership.

The source documents establish required properties but do not establish an existing AIO Hub runtime, database, queue, deployment, destination contract, or canonical production stack. Therefore, this ADR does not claim that any technology is already deployed.

## 2. Current evidence and constraints

1. AIO Hub has a dedicated private repository and a documentation-only greenfield scaffold.
2. No backend, authentication, persistence, queue, worker, dispatcher, or runtime has been verified in this repository.
3. Neon is not an available/approved choice; do not connect or select it by inference.
4. `ADR-CTO-001` in Notion remains a draft and is the source decision worksheet; this repository ADR is a new, versioned technical work artifact, not a claim that the Notion record was ratified.
5. `AIO-TECH-CONTRACT-001 v0.2.9-draft` requires durable authority, atomic reservation, owner identity, reservation ID, monotonic fencing token, lease, and fencing at persistence and dispatch.
6. `AIO-TECH-AUDIT-009` keeps AUD9-01 and AUD9-02 as blockers. AUD9-02 concerns concrete destination contracts and remains separate.
7. No technology, provider, engine, paid plan, environment, or service has been selected or authorized here.

## 3. Proposed architectural direction (not final selection)

Use a **durable transactional coordination authority** as the canonical source of truth for reservation ownership, reservation lifecycle, fencing generation, and dispatch intent. It must support atomic conditional state transitions, uniqueness constraints, durable commits, and a transaction model that can be demonstrated under concurrent acquisition and recovery.

A transactional outbox may be used to persist dispatch intent in the same transaction as the state transition that authorizes it. A dispatcher must re-check current ownership and fencing immediately before attempting delivery.

This is a solution-class recommendation only. The CEO has directed that the initial deployment target be **single-region**, with expansion to be reconsidered later against evidence and requirements. This constrains the initial topology but does not select a region, database product, cloud provider, framework, queue, hosting model, or HA configuration. The CTO must compare concrete candidates against the criteria in Section 7 and record the final selection in a ratified ADR. A single-region design must still define regional failure, backup/restore, availability, RPO/RTO, and recovery behavior.

## 4. Candidate architecture patterns

| Pattern | Strengths | Risks / proof obligations | Preliminary position |
|---|---|---|---|
| Transactional database as sole coordination authority, with constraints/CAS and transactional outbox | Atomic reservation and durable state can share one commit boundary | Actual isolation, failover, restore, token monotonicity, and dispatch fencing depend on selected engine/configuration and destination support | Preferred class for evaluation; not selected |
| Dedicated consensus/lock service | Explicit coordination primitives and leases | Operational complexity, recovery/restore semantics, durable business state integration, cost, and destination enforcement still require proof | Evaluate only against concrete operational evidence |
| Hybrid database plus dedicated coordination service | Can separate business state from coordination | Two authorities create partial-failure and consistency problems; ownership reconciliation becomes harder | Not preferred unless a concrete need and proof justify it |
| Queue as the ownership authority | Delivery buffering and decoupling | Queue delivery/ordering does not by itself prove exclusive ownership, monotonic fencing, or absence of remote effects | Not acceptable as sole authority |
| Cache/distributed lock as sole authority | Fast lease acquisition | Persistence, partitions, failover, restore, and token reuse may violate safety | Not acceptable as sole authority without a separate durable authority |
| Process-local lock | Simple | Does not coordinate multiple processes/nodes and cannot fence a remote destination | Rejected for distributed execution |
| Manual controlled execution for unsupported destinations | Avoids unsafe automated retries | Requires named authority, explicit human confirmation, and immutable audit trail | Required fallback where destination guarantees cannot be proven |

## 5. Safety invariants

The implementation, if later authorized, must prove all of the following:

1. **Single current owner:** at most one valid reservation exists for the defined task/cycle scope.
2. **Atomic acquisition:** concurrent contenders cannot both obtain valid ownership.
3. **Monotonic fencing:** a newly granted ownership generation has a strictly newer fencing token in its defined scope.
4. **No token resurrection:** failover, backup/restore, point-in-time recovery, and replay cannot make an old token valid again.
5. **Stale-worker rejection:** a worker with an obsolete token cannot cause a protected effect.
6. **Dispatch-boundary enforcement:** a local worker check alone is insufficient; the effective destination must reject stale generations or provide a contractually sufficient idempotency/readback mechanism.
7. **Fail-closed uncertainty:** loss of quorum/authority, uncertain lease/token, partition, clock ambiguity, or incomplete readback blocks new dispatch.
8. **STARTING is not dispatch permission:** the transition to STARTING reserves work but does not itself authorize an external effect.
9. **Unknown outcome is not retry permission:** OUTCOME_UNKNOWN / RECONCILIATION_REQUIRED blocks automatic retry.
10. **Outbox is not exactly-once:** transactional outbox reduces local commit/publish gaps but cannot make a remote effect atomic with the local database.
11. **No unsupported exactly-once claim:** exactly-once effect cannot be claimed unless the destination participates through verified fencing or idempotency semantics.
12. **Auditability:** each reservation and dispatch attempt correlates task_id, cycle_id, attempt_id, reservation_id, dispatch_id, idempotency_key, owner_id, fencing_token, and timestamps under a documented uniqueness policy.

## 6. Proposed logical components and trust boundaries

- **Central Orchestrator:** sole orchestration authority; requests and interprets work but does not bypass the coordination authority.
- **Coordination Authority:** canonical durable owner of reservation, lease, fencing generation, and dispatch intent.
- **Worker / Executor:** performs work only while its reservation and fencing generation remain valid; cannot self-assign ownership.
- **Outbox / Dispatcher:** transports authorized intent; revalidates authority before dispatch; never treats queue presence as proof of current ownership.
- **Destination Adapter:** implements a destination-specific contract and must surface authoritative outcomes.
- **Reconciliation / Human Escalation:** resolves unknown, partial, or conflicting outcomes; manual action requires an identified owner and audit record.
- **Execution Trace:** records causally linked events and evidence; a log alone is not the source of ownership truth.

Trust boundary: the coordination authority controls local authorization; the destination controls acceptance of the external effect. These are separate boundaries. A successful local check cannot prove remote fencing.

## 7. Required CTO comparison and inventory

Before choosing an engine or provider, record for each concrete candidate:

- product, edition, version, hosting model, region, and operational owner;
- transaction and isolation semantics relevant to conditional reservation;
- uniqueness/constraint and compare-and-set support;
- durability guarantees and acknowledged-commit behavior;
- failover, quorum, partition, clock, and lease behavior;
- backup, restore, point-in-time recovery, replay, and monotonic-token preservation;
- outbox/transaction integration and delivery semantics;
- authentication, authorization, secret management, network boundaries, and audit logs;
- observability, retention, backup testing, disaster recovery, and support model;
- operating cost, usage assumptions, limits, lock-in, and required CEO approval if spending is involved;
- destination-side fencing/idempotency capabilities for each real operation.

Required inventory sources: the actual authorized AIO Hub repository/ref, verified environment manifests, deployed service configuration, database/queue metadata, and owner-confirmed destination contracts. If no deployed infrastructure exists, state **GREENFIELD — NO EXISTING RUNTIME IDENTIFIED** and compare candidates without implying deployment.

## 8. Failure model and required behavior

| Failure boundary | Required safe behavior |
|---|---|
| Before reservation commit | No owner granted; contender remains eligible under authority rules |
| Reservation committed but response lost | Read authoritative reservation; do not create a second reservation based on timeout |
| Worker starts but dispatch is not authorized | Remain non-dispatchable; recover only through authoritative state |
| Outbox committed but dispatcher has not read it | Dispatcher reads durable intent and validates current fencing before sending |
| Dispatcher validates, then crashes before sending | Reconcile dispatch state; do not infer send or non-send from process failure alone |
| Remote send may have occurred, response lost | OUTCOME_UNKNOWN; authoritative destination readback required; no automatic retry |
| Destination accepted effect but local confirmation failed | Reconcile by destination contract and correlation IDs |
| Lease expires while old worker is still alive | Old worker is stale; destination must reject stale fencing or operation is not safely automatable |
| Quorum/authority unavailable or network partition | Fail closed; no new dispatch |
| Backup/restore/replay | Preserve monotonicity or establish a controlled new fencing epoch before any worker can dispatch |

A timeout, HTTP error, worker death, expired lease, or eventually consistent negative query is not proof of CONFIRMED_NO_EFFECT.

## 9. Destination contract dependency (AUD9-02)

This ADR cannot close AUD9-02. For each destination/operation, a separate DestinationContract must identify the destination owner, operation type, authentication authority, authoritative readback method, consistency and visibility window, pagination and historical coverage, tombstones/retention, idempotency scope and duration, positive/negative/partial/conflicting evidence, retry conditions, compensation, and human approval.

Until such a contract is completed and ratified by the destination owner and required reviewers, any potentially dispatched operation with an uncertain result remains OUTCOME_UNKNOWN / RECONCILIATION_REQUIRED. Do not automatically retry.

## 10. Validation plan — design only, not executed

After a concrete engine and test environment are selected and separately authorized, the test plan must include:

- two or more concurrent reservation contenders; assert exactly one valid owner;
- stale worker dispatch after a newer fencing token is issued; assert rejection at the effective boundary;
- lease renewal/expiry with network partition and delayed worker;
- process crash before/after reservation commit and before/after outbox commit;
- dispatcher crash before send and after possible send;
- failover during reservation and dispatch;
- backup/restore and point-in-time recovery; assert token and identifier non-reuse;
- destination timeout, delayed visibility, duplicate response, partial effect, and conflicting readback;
- replay and duplicate event delivery;
- evidence that every unsafe/ambiguous state fails closed.

Each test requires a defined oracle, PASS/FAIL threshold, environment, synthetic fixtures, command, commit SHA, timestamp, and retained logs. No test is claimed as executed in this document.

## 11. Ratification gates

This ADR can be submitted for ratification only when:

- CTO provides a concrete inventory and candidate comparison;
- a specific engine/version/configuration is selected with evidence;
- transaction, uniqueness, lease, fencing, failover, restore, and dispatch semantics are explicit;
- sequence diagrams and full crash/failure matrix are attached;
- OPS and Central Orchestrator review state transitions and recovery authority;
- Security/Risk reviews fail-closed behavior and trust boundaries;
- destination limitations are documented without claiming AUD9-02 is closed;
- any budget, paid service, integration, permission change, or external commitment receives separate required approval.

After ratification, a separate implementation and test authorization is still required.

## 12. Current status

- ADR-002: RATIFIED by CEO on 2026-12-13 (v1.0). Renumbered from a duplicate `ADR-001` on 2026-12-13. Ratification covers the decision in this ADR; implementation, wiring and any live operation still require separate authorization.
- Stack and engine: NOT SELECTED.
- Backend, database, queue, workers, dispatcher: NOT IMPLEMENTED / NOT VERIFIED.
- Schema freeze: BLOCKED.
- AUD9-01: OPEN / BLOCKER.
- AUD9-02: OPEN / SEPARATE BLOCKER.
- Tests and fixtures: NOT EXECUTED / NOT CREATED by this document.
- Integration, migration, deployment, and production: NOT EXECUTED / NOT AUTHORIZED.

## 13. Source records

- Notion ADR-CTO-001 v0.1 (draft): https://app.notion.com/p/409fd84ad777815ca534e4e05db9dc5d
- AIO-TECH-CONTRACT-001 v0.2.9-draft: https://app.notion.com/p/409fd84ad77781d9901cd1cabddcee11
- AIO-TECH-AUDIT-009: https://app.notion.com/p/409fd84ad777818b981ffd4cd400f20b
- AIO-TECH-REMEDIATION-009: https://app.notion.com/p/409fd84ad777815d8877ffe1fee013f7
- AIO Hub repository: https://github.com/wfjajara/aio-hub
