# AIO Hub — Single-Region Deployment Requirements Worksheet v0.1

- **Status:** WORKING DOCUMENT — CEO DIRECTION RECORDED — REQUIREMENTS NOT YET RATIFIED
- **Date:** 2026-10-30
- **Scope:** AUD9-01 / ADR-001
- **Decision owner:** CEO
- **Technical role accountable when implemented:** CTO digital role
- **Related:** `docs/decisions/ADR-001-coordination-reservation-fencing.md`; `docs/decisions/ADR-001-candidate-technology-evaluation.md`

## 1. Confirmed executive direction

The CEO has directed that the initial AIO Hub deployment target be **single-region**. This is a topology constraint for the initial design, not a selection of a geographic region, cloud provider, hosting product, database engine, availability architecture, or paid plan. Future multi-region expansion requires a separate evidence-based decision.

## 2. Decision boundary

This worksheet converts the single-region direction into explicit inputs required before ADR-001 can be concretely ratified. It does not fill unknown values by assumption and does not authorize purchasing, account creation, credential issuance, infrastructure provisioning, integration, testing against live systems, migration, deployment, or production operation.

## 3. Required requirements register

| ID | Requirement | Current value | Required evidence / decision | Responsible digital role |
|---|---|---|---|---|
| SR-01 | Geographic region | UNDECIDED | Latency, data residency, legal and provider availability analysis; CEO selection | CTO proposes; Security/Risk reviews; CEO decides |
| SR-02 | Hosting/provider | UNDECIDED | Comparable architecture, support, portability, security and cost evidence | CTO proposes; CEO decides |
| SR-03 | Database engine/version | UNDECIDED; PostgreSQL 18 is preliminary baseline candidate | Concrete version/configuration, constraints, transaction semantics, HA and restore proof plan | CTO proposes; CEO ratifies |
| SR-04 | Availability objective | UNDECIDED | Target service availability and permitted maintenance window | OPS proposes; CEO approves |
| SR-05 | Regional failure posture | UNDECIDED | Recovery mode, manual fallback, acceptable downtime and decision authority | CTO + OPS; CEO approves |
| SR-06 | RPO | UNDECIDED | Maximum acceptable data loss, with rationale and measurable backup/replication design | CTO + OPS propose; CEO approves |
| SR-07 | RTO | UNDECIDED | Maximum acceptable recovery time, with tested restoration procedure | CTO + OPS propose; CEO approves |
| SR-08 | Workload profile | UNKNOWN | Expected jobs/day, peak concurrent contenders, write rate, payload size, retention and burst profile | Product/Operations role when implemented; CEO confirms business assumptions |
| SR-09 | HA topology inside one region | UNDECIDED | Failure-domain separation, quorum/replica design, single-node failure behavior and cost | CTO proposes; Security/Risk and OPS review |
| SR-10 | Backup/PITR | UNDECIDED | Backup frequency, retention, encryption, restore point, immutable/offsite copy and restore test | CTO + Security/Risk + OPS |
| SR-11 | Fencing epoch recovery | OPEN | Demonstrate monotonic generation across failover, restore, replay and environment cloning; no token resurrection | Engineering + CTO |
| SR-12 | Observability and audit retention | UNDECIDED | Metrics, alerts, trace retention, tamper resistance, access controls and cost | OPS + Security/Risk |
| SR-13 | Security baseline | UNDECIDED | Identity, least privilege, secret management, encryption, network boundaries, incident response | Security/Risk |
| SR-14 | Monthly cost ceiling | UNDECIDED | Itemized estimate for compute, database, backups, networking, observability, support and contingency | CFO digital role when implemented; CEO approves |
| SR-15 | Operator capacity | UNKNOWN | Who/which implemented digital role handles incidents, upgrades, restores and on-call escalation | CEO confirms operating model |
| SR-16 | Destination compatibility | OPEN — AUD9-02 SEPARATE | Per-operation DestinationContract, stale-token rejection or idempotency plus authoritative readback | Destination owner + Security/Risk |

## 4. Single-region design guardrails

1. Single-region does not mean single-process or necessarily single-instance. High availability within the region must be explicitly evaluated.
2. Regional outage remains a failure scenario. The design must state whether the system stops safely, enters a documented manual mode, or recovers in-region; no implicit cross-region failover is assumed.
3. Database transactions and outbox consistency do not prove exactly-once remote effects.
4. A worker-side token check cannot eliminate the race between local validation and remote acceptance.
5. Without destination-side fencing or a sufficiently strong idempotency/readback contract, the affected operation remains manual/blocked.
6. Loss of authority, uncertain lease/token, incomplete readback, or ambiguous remote outcome must fail closed.
7. Backup/restore must not resurrect a previously valid fencing token.
8. No provider, engine, region, plan or cost is selected by this worksheet.

## 5. Required deliverables before ADR-001 ratification

- A filled requirements register with source/evidence for every non-unknown value.
- At least one concrete single-region topology and a failure-domain diagram.
- Candidate engine/version/configuration comparison against the actual workload and RPO/RTO.
- Itemized operating-cost estimate and explicit CEO-approved ceiling.
- Transaction and fencing algorithm, including epoch handling through backup/restore/replay.
- Failure matrix covering process crash, node loss, regional outage, network partition, clock uncertainty, backup restore, duplicate delivery and ambiguous destination response.
- DestinationContract inventory for every automated operation, or explicit manual/blocked disposition.
- Independent OPS and Security/Risk reviews, plus Central Orchestrator dependency review.
- Reproducible test plan with acceptance oracles, authorization boundary and rollback procedure.

## 6. Current decision status

| Decision | Status |
|---|---|
| Initial topology is single-region | **CEO DIRECTION RECORDED** |
| Geographic region | NOT DECIDED |
| Provider/hosting | NOT DECIDED |
| Database engine | NOT SELECTED; PostgreSQL 18 remains preliminary candidate |
| HA/RPO/RTO/availability | NOT DEFINED |
| Workload and cost ceiling | NOT DEFINED |
| Fencing implementation | NOT IMPLEMENTED / NOT TESTED |
| Destination contracts | AUD9-02 OPEN, separate blocker |
| ADR-001 ratification | BLOCKED — requirements and technical proof incomplete |
| Provisioning/deployment/production | NOT AUTHORIZED BY THIS DOCUMENT |

## 7. Next action

The next technical work package is to prepare a CTO-role evidence pack that proposes concrete values/options for SR-01 through SR-15 without pretending the digital CTO agent is already operational. Any recommendation must identify assumptions, primary sources, trade-offs, unknowns and the CEO decisions required. Do not provision or purchase anything as part of that work.

## 8. Audit note

This worksheet was prepared as a documentary planning artifact. It is not a signed CTO-agent output, not a ratified ADR, not a production architecture, and not evidence of implementation or testing.
