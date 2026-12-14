# AIO Hub — DIGITAL-CTO-01 Single-Region Infrastructure Evidence Pack v0.1

- **Status:** PRELIMINARY DOCUMENTARY RESEARCH — NOT CTO AGENT SIGN-OFF — NOT RATIFIED
- **Date:** 2026-10-30
- **Workstream:** AUD9-01 / ADR-002 (renumbered from duplicate `ADR-001` on 2026-12-13)
- **Decision authority:** CEO
- **Technical accountability:** CTO digital role, once implemented and verified operational
- **Related:** single-region-deployment-requirements-worksheet.md; ADR-002-coordination-reservation-fencing.md; ADR-001-candidate-technology-evaluation.md

## 1. Executive summary

The CEO direction is to begin with a **single geographic cloud region**. This does not prohibit using multiple availability zones inside that region for high availability (HA). A multi-zone HA database remains a single-region deployment; it does not provide continuity if the entire region is unavailable.

The evidence reviewed supports keeping a managed PostgreSQL service as the first deployment class to evaluate, rather than self-managing database infrastructure at the beginning. This is a **direction for evaluation only**, not a vendor selection or authorization to provision.

Three concrete managed PostgreSQL candidates are documented for the next comparison:

1. Amazon RDS for PostgreSQL with Multi-AZ.
2. Google Cloud SQL for PostgreSQL with regional HA.
3. Azure Database for PostgreSQL Flexible Server with HA.

No provider can be ranked conclusively until the target geography, workload, data-residency constraints, RPO/RTO, availability objective, operator capacity, support needs and cost ceiling are known. Region-specific service availability and PostgreSQL major-version support must be checked at selection time.

## 2. Key architectural distinction

| Topology | What it protects against | What it does not establish |
|---|---|---|
| Single instance / single zone | Some managed host/storage recovery, depending on service | Automatic protection against zone failure |
| One region, HA across zones | Selected instance/zone failures within the region | Recovery from total regional outage |
| Multi-region DR | Potential recovery from regional outage | Not included in the initial CEO direction; separate decision and cost |

**Recommendation:** evaluate a one-region, multi-zone HA configuration if the chosen region and service support it and if the cost is justified. Define a regional-outage posture separately: stop safely and use a documented recovery/manual procedure unless the CEO later approves a secondary-region design.

## 3. Official-provider evidence reviewed

### 3.1 Amazon RDS for PostgreSQL — Multi-AZ

Official references:
- https://aws.amazon.com/rds/features/multi-az/
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.Failover.html

Documented points:
- Multi-AZ with one standby synchronously replicates to a standby in another Availability Zone.
- AWS describes automatic failover and zero-data-loss behavior for the supported Multi-AZ configuration; the detailed failover guide says typical failover is 60–120 seconds and can take longer depending on workload/recovery.
- The standby in the one-standby model is not a read-serving replica.
- A separate Multi-AZ option with two readable standbys has different characteristics and cost; it should not be assumed to be equivalent to the one-standby pattern.

AIO assessment:
- Viable candidate for same-region HA.
- Must verify selected region, engine major version, instance/storage options, backup/PITR, failover behavior, networking, IAM/secrets integration and full monthly estimate.
- Vendor-described failover is not proof of application-level recovery or fencing correctness.

### 3.2 Google Cloud SQL for PostgreSQL — Regional HA

Official references:
- https://docs.cloud.google.com/sql/docs/postgres/high-availability
- https://docs.cloud.google.com/sql/docs/postgres/configure-ha
- https://docs.cloud.google.com/sql/docs/postgres/intro-to-cloud-sql-disaster-recovery

Documented points:
- Regional HA uses a primary and standby in separate zones within the configured region, with synchronous replication to persistent disks in both zones before commit acknowledgment.
- Google documents an expected failover interruption of approximately 60 seconds, with actual behavior depending on environment.
- Google states that an HA-configured Cloud SQL instance costs twice as much as a standalone instance for the included CPU, RAM and storage.
- Cloud SQL configured as regional HA is still a regional service; regional outage requires a separate cross-region recovery arrangement.

AIO assessment:
- Viable candidate for same-region HA.
- The documented 2x comparison is specific to the cited Cloud SQL HA configuration and is not a total-cost comparison against AWS or Azure.
- Must verify region/zone availability, PostgreSQL version, machine/storage configuration, backup location and retention, PITR, network/security controls, connection behavior and total cost.

### 3.3 Azure Database for PostgreSQL Flexible Server — HA

Official references:
- https://learn.microsoft.com/en-us/azure/postgresql/high-availability/concepts-high-availability
- https://learn.microsoft.com/en-us/azure/postgresql/high-availability/concepts-high-availability?view=azuresql-db

Documented points:
- Azure supports zone-redundant HA with a standby in a different availability zone, and same-zone (zonal) HA.
- The documentation describes synchronous commit to primary and standby for HA.
- Zone-redundant HA is designed for zone-level failures; availability depends on region and service support.
- Azure documents a 60–120 second failover range for zone-redundant HA and distinguishes zonal from zone-redundant recovery behavior.
- PITR is needed for logical errors because accidental changes on the primary are replicated to the standby.

AIO assessment:
- Viable candidate for same-region HA.
- Must verify whether the target region supports zone-redundant HA and the intended PostgreSQL version/SKU.
- Must model synchronous replication latency, backup/PITR recovery, network/security integration and total cost.

## 4. Comparative decision matrix

| Dimension | Amazon RDS PostgreSQL Multi-AZ | Google Cloud SQL PostgreSQL regional HA | Azure PostgreSQL Flexible Server HA |
|---|---|---|---|
| Same-region multi-zone HA | Documented | Documented | Documented where supported |
| Synchronous standby replication | Documented | Documented | Documented |
| Vendor-published failover guidance | Typically 60–120 sec in detailed guide | About 60 sec expected, environment-dependent | 60–120 sec for zone-redundant HA |
| Regional outage protection | Not supplied by same-region Multi-AZ alone | Not supplied by regional HA alone | Not supplied by same-region HA alone |
| Backup/PITR | Must validate exact configuration/retention | Must validate backup/PITR and backup location | PITR documented; validate retention and restore behavior |
| Relative price evidence | No normalized estimate yet | HA instance documented as 2x standalone compute/RAM/storage | No normalized estimate yet |
| Target-region availability | Unknown | Unknown | Unknown |
| PostgreSQL major-version availability | Unknown for selected region/service configuration | Unknown for selected region/service configuration | Unknown for selected region/service configuration |
| AIO Hub fit | Candidate | Candidate | Candidate |
| Selection | **NOT SELECTED** | **NOT SELECTED** | **NOT SELECTED** |

These figures and capabilities are provider-documented service characteristics, not an independent benchmark or a guarantee for AIO Hub. The failover times are not an AIO service-level objective.

## 5. Preliminary recommendation

**Recommendation for the next decision gate:** keep managed PostgreSQL with in-region HA as the preferred solution class, and compare the three provider candidates only after the CEO confirms the geographic/data-residency target and the workload assumptions are recorded.

Do not select a provider solely on headline failover time or database price. Score each candidate against:
1. Region and data-residency fit.
2. PostgreSQL major-version support and upgrade policy.
3. HA failure domains and actual failover behavior.
4. Backup retention, PITR, restore time and recovery evidence.
5. Identity, secrets, private networking, encryption and audit controls.
6. Operator complexity and incident response.
7. Monthly total cost: compute, HA standby, storage, I/O, backups, network, observability, support, taxes and contingency.
8. Portability and exit/recovery path.
9. Compatibility with the reservation transaction model and outbox.
10. Evidence that fencing generations cannot be resurrected after failover, restore or replay.

No numeric weighted score is assigned because CEO-approved weights, workload and budget ceiling are not available. Creating a score now would manufacture precision.

## 6. AIO-specific safety constraints — not solved by provider HA

Managed database HA does **not** by itself deliver the AUD9-01 safety properties:

- A unique/conditional transactional reservation model must ensure at most one valid owner per task/cycle.
- Fencing generations must be monotonic and must not resurrect after restore, failover, replay or environment cloning.
- The dispatcher must validate current authority at the dispatch boundary.
- A local worker check cannot eliminate the time-of-check/time-of-use gap before a remote destination accepts an operation.
- Each automated destination/operation needs an AUD9-02 DestinationContract: native stale-token rejection, or sufficiently strong idempotency plus authoritative operation-status readback.
- If destination guarantees are absent, the operation stays manual/blocked.
- An ambiguous remote result remains OUTCOME_UNKNOWN / RECONCILIATION_REQUIRED; no blind retry.
- Loss of authority, incomplete readback or uncertain ownership fails closed.

## 7. Required inputs to complete provider scoring

| Input | Status | Decision/evidence needed |
|---|---|---|
| Target country / data residency | UNKNOWN | CEO confirms target market and applicable residency constraints |
| Geographic region | UNDECIDED | CTO-role research presents supported regions; CEO selects |
| Cloud-provider preference / existing contractual relationship | UNKNOWN | Verify authoritative account/contract context; do not assume |
| Workload profile | UNKNOWN | Jobs/day, peak concurrency, writes, payload, retention, burst |
| Availability objective | UNDECIDED | Business impact and acceptable planned downtime |
| RPO / RTO | UNDECIDED | CEO-approved business thresholds |
| Monthly cost ceiling | UNDECIDED | CFO-role estimate and CEO approval |
| Operator/support model | UNKNOWN | Confirm who owns patching, alerts, restore and incidents |
| Destination contracts | OPEN — AUD9-02 | Per-destination, per-operation evidence |

## 8. Proposed next technical sequence

1. Resolve target geography and data-residency constraints.
2. Obtain a comparable regional capability matrix for all three providers.
3. Build a transparent monthly cost model using one identical illustrative workload; label every assumption.
4. Produce a concrete single-region architecture and failure matrix.
5. Specify reservation schema/transaction boundaries, outbox and fencing epoch recovery.
6. Obtain explicit reviews from OPS, Security/Risk and Central Orchestrator.
7. Submit a complete ADR-001 for CEO ratification.
8. Only after the appropriate specific authorization, prepare an isolated non-production proof plan. No live integration, provisioning, spend, migration or deployment is included here.

## 9. Current status and non-authorization

- Single-region initial direction: **CEO DIRECTION RECORDED**.
- Managed PostgreSQL with in-region HA: **PRELIMINARY RECOMMENDATION FOR EVALUATION**.
- AWS RDS / Google Cloud SQL / Azure Flexible Server: **CANDIDATES ONLY**.
- Region/provider/engine/version/plan/cost ceiling: **NOT SELECTED**.
- CTO agent sign-off: **NOT EVIDENCED**.
- ADR-001 ratification: **OPEN**.
- AUD9-01: **OPEN / BLOCKER**.
- AUD9-02: **OPEN / SEPARATE BLOCKER**.
- Purchase, cloud account creation, credential issuance, resource provisioning, integration, live tests, migration, deployment and production: **NOT AUTHORIZED BY THIS DOCUMENT**.

This is a research and architecture-planning artifact, not a signed CTO-agent opinion, vendor recommendation approved for purchase, implementation, or production approval.
