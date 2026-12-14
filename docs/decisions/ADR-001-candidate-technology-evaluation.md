# AIO Hub — ADR-001 Candidate Technology Evaluation v0.1

- **Status:** PRELIMINARY EVIDENCE-BASED COMPARISON — NOT A CTO AGENT SIGN-OFF — NOT RATIFIED
- **Date:** 2026-10-30
- **Scope:** AUD9-01 coordination authority candidate evaluation
- **Decision owner:** CEO
- **Digital role accountable when implemented:** CTO
- **Related:** `docs/decisions/ADR-002-coordination-reservation-fencing.md` (renumbered from duplicate `ADR-001` on 2026-12-13)

## 1. Executive finding

Three transactional SQL candidates merit further evaluation: PostgreSQL 18 (single-region transactional authority baseline), CockroachDB (distributed SQL with SERIALIZABLE default), and YugabyteDB YSQL (distributed SQL with Serializable support and distributed ACID transactions). This is a shortlist, not a vendor or engine selection.

**No candidate is proven fit yet.** The workload, deployment model, target regions, availability objective, RPO/RTO, cost ceiling, operator capability, and concrete destination contracts are not yet specified. No benchmark, failover drill, restore drill, or fencing proof has been executed.

## 2. Non-negotiable decision criteria

1. Atomic reservation acquisition with a unique scope constraint or equivalent conditional transaction.
2. Durable owner, reservation ID, lease state, and monotonic fencing generation.
3. A clear commit point for reservation state and dispatch intent (transactional outbox or a demonstrably equivalent design).
4. Explicit serialization/conflict/retry semantics; ambiguous outcomes must not trigger blind retries.
5. Failover, quorum, partition, clock, backup, restore, and replay behavior documented and testable.
6. No token resurrection after restore, rollback, failover, or environment cloning; fencing epoch must be designed explicitly.
7. Dispatcher revalidates current authority immediately before dispatch.
8. Destination-side stale-token rejection or an operation-specific idempotency/readback contract. Database selection alone cannot provide this.
9. Auditable backups, restore exercises, security controls, and measurable operating costs.
10. Fits the actual workload and operating capacity without paying for distributed complexity that is not justified.

## 3. Candidate comparison

| Candidate | Verified capabilities from official documentation | Fit for this use case | Material gaps / risks | Preliminary disposition |
|---|---|---|---|---|
| PostgreSQL 18 | SERIALIZABLE isolation; explicit row locks such as `SELECT FOR UPDATE`; WAL-based crash recovery and continuous archiving/PITR | Strong baseline for a single-region authority where a carefully designed transaction/constraint model is sufficient | HA/failover and restore architecture depend on chosen deployment/operating model; application must handle serialization failures; cross-region consensus is not supplied by a single instance; monotonic fencing across restore must be designed above the engine | **Keep as baseline candidate**; prove concurrency, failover, restore, and token epoch behavior |
| CockroachDB | ACID transactions; SERIALIZABLE default; transaction contention and retry errors are part of client behavior; distributed deployment/replication model | Candidate where multi-node/multi-region resilience is a real requirement and its operational/cost trade-offs are justified | Retry behavior must be implemented correctly; ambiguous outcomes still require idempotency/reconciliation; exact backup/restore, topology, region, and commercial cost need candidate-specific validation | **Keep as distributed candidate**; test ambiguous commit and recovery semantics |
| YugabyteDB YSQL | Distributed ACID transactions; YSQL supports Serializable, Snapshot, and Read Committed; explicit row/table locking; distributed snapshots and PITR capabilities documented | Candidate where PostgreSQL-compatible SQL plus distributed transactional behavior is needed | Version/configuration matters; documented defaults and isolation behavior vary by release/config; multi-node operations, restore and clock/conflict behavior need specialist validation; commercial and operational costs unknown | **Keep as distributed candidate**; verify exact release, defaults, restore and operational model |

## 4. Evidence from primary documentation

- PostgreSQL 18 documents Serializable transaction mode and its transaction semantics: https://www.postgresql.org/docs/current/sql-start-transaction.html
- PostgreSQL 18 documents row-level locking, including `FOR UPDATE`: https://www.postgresql.org/docs/18/explicit-locking.html
- PostgreSQL 18 documents WAL continuous archiving and point-in-time recovery, including operational requirements and caveats: https://www.postgresql.org/docs/18/continuous-archiving.html
- CockroachDB documents ACID transactions, SERIALIZABLE default behavior, contention and client retry requirements: https://www.cockroachlabs.com/docs/stable/developer-basics.html
- YugabyteDB documents distributed ACID transactions and YSQL transaction/isolation support: https://docs.yugabyte.com/stable/explore/transactions/
- YugabyteDB documents distributed snapshots and point-in-time recovery: https://docs.yugabyte.com/stable/manage/backup-restore/

These sources establish product-documented capabilities, not that a given configuration will satisfy AIO Hub's complete safety requirements. No external destination contract or destination-side fencing behavior is proven by these database references.

## 5. Important design distinction: fencing is not just a database feature

A database can serialize and durably store the current reservation generation. That does not, by itself, stop an already-running worker from sending a request to an external destination after its lease expires. The safety property requires one of:

- The destination natively validates and rejects stale fencing generations; or
- The destination supports a sufficiently strong idempotency key and authoritative operation-status readback for the specific operation; or
- The operation remains manual/blocked when neither guarantee exists.

An application-side check immediately before network I/O narrows the race but cannot eliminate the gap between the check and remote acceptance. AUD9-02 remains a separate prerequisite for destination-specific automation.

## 6. What is not yet comparable

| Dimension | Current status | Evidence needed |
|---|---|---|
| Actual workload / concurrency / throughput | UNKNOWN | Workload model and expected peak contenders/operations |
| Deployment topology / regions | UNKNOWN | Geographic and availability requirements |
| RPO / RTO / failover objective | UNKNOWN | CEO-approved business objectives, then provider design |
| Total cost | NOT ESTIMATED | Comparable architecture, region, HA shape, storage, backup, egress, support, operator time and budget ceiling |
| Security / identity / network isolation | NOT SELECTED | Threat model, auth boundary, key management, network model and audit needs |
| Operational skills / support | UNKNOWN | Capability and maintenance model for self-managed vs managed options |
| Destination enforcement | UNKNOWN | Concrete DestinationContract per destination and operation (AUD9-02) |

No pricing is stated because a like-for-like deployment shape and workload are not defined. No paid trial or service has been started.

## 7. Recommended next decision package

Before choosing an engine, complete these inputs:

1. Define a small, explicit initial workload and peak concurrency assumptions.
2. Set availability, RPO and RTO objectives; specify whether single-region is acceptable initially.
3. Define an initial budget ceiling and whether managed services are permitted.
4. Decide who/what operates the service: a digital agent can supervise, but infrastructure operations still require authorized provider access and a tested runbook.
5. Select one candidate for an isolated, non-production proof only after the CEO separately authorizes any service, cost, account connection, credentials, or infrastructure creation.
6. Execute deterministic tests for simultaneous acquisition, lease expiry, stale worker, commit ambiguity, dispatcher crash, failover, backup/restore, and monotonic fencing epoch.
7. Obtain destination contracts under AUD9-02 before any real external dispatch is considered.

## 8. Preliminary recommendation

Do not ratify a technology at this checkpoint. Keep PostgreSQL 18 as the simplest baseline candidate for a single-region design; keep CockroachDB and YugabyteDB as distributed alternatives only if explicit availability/scale requirements justify their complexity. This is an evaluation ordering, not a final CTO decision.

## 9. Current decision state

- Candidate shortlist: PREPARED.
- Official-source capability review: PREPARED.
- Workload / regions / RPO / RTO / budget: OPEN.
- Engine/provider/version/hosting: NOT SELECTED.
- CTO digital agent sign-off: NOT AVAILABLE / NOT VERIFIED OPERATIONAL.
- OPS / Security-Risk / Central Orchestrator reviews: OPEN.
- ADR-001 ratification: NOT SUBMITTED AS FINAL DECISION.
- Implementation, paid service, connection, credentials, migration, live test, deployment and production: NOT AUTHORIZED BY THIS DOCUMENT.
- AUD9-01: OPEN / BLOCKER.
- AUD9-02: OPEN / SEPARATE BLOCKER.

## 8A. CEO direction — initial single-region deployment

On 2026-10-30, the CEO selected **one region for the initial AIO Hub deployment**, with the possibility of a later expansion decision. This is an initial deployment constraint, not an engine/provider/hosting selection and not a multi-region prohibition for the future.

Consequences for this evaluation:
- Prioritize a simple single-region topology and avoid paying/operating distributed multi-region complexity without a demonstrated requirement.
- PostgreSQL 18 remains the leading baseline candidate for the next concrete design comparison, subject to workload, availability, RPO/RTO, recovery, fencing-epoch and operational proof.
- CockroachDB and YugabyteDB remain comparison references only; reconsider them if later requirements justify distributed SQL or multi-region resilience.
- A single-region design still requires a documented failure/recovery model, backups, restore drills, availability objectives, and safe behavior during regional outage. “Single-region” does not mean “single instance without HA” by default.
- No region, cloud provider, managed service, database engine, service plan, or budget has been selected.

The next decision inputs remain workload/peak concurrency, availability objective, RPO/RTO, operating model, and budget ceiling. The CEO direction does not authorize a paid service, account connection, credentials, environment creation, tests, migration, deployment, or production operation.
