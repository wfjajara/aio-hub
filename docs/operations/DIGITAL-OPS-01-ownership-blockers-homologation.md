# DIGITAL-OPS-01 — Operational Ownership, Blockers & Homologation Criteria v0.1

- Status: REVIEW PACKAGE — CEO SUBMISSION AFTER ROLE REVIEWS — NOT HOMOLOGATED
- Date: 2026-10-30
- Scope: AIO Hub / AUD9-01, with AUD9-02 as a separate dependency.

## 1. Responsibility and evidence matrix

| Function | Accountability | Required artifact | Current state |
|---|---|---|---|
| COO / OPS | Operational owner of DIGITAL-OPS-01 | Signed operational review, accepted runbooks, recovery and escalation model | REVIEW REQUIRED |
| CTO | Technical authority for platform and ADR-001 | Engine-specific semantics, failover/restore review, technical sign-off | OPEN |
| Senior Software Engineer / Full Stack | Detailed design and testability | Failure injection plan, state transitions, test harness design | OPEN |
| Central Orchestrator | Single coordination authority and gate tracking | Dependency review, traceability, stop/restart governance | OPEN |
| Security / Risk | Independent control review | Identity, permission, secrets, network, manual intervention, fail-closed review | OPEN |
| CFO | Financial assessment where infrastructure/service costs arise | Cost ceiling and operating-cost review | OPEN |
| CEO | Human final approver for reserved decisions | Explicit ratification/authorization at applicable gate | RESERVED |

Role assignment is not proof that an AI agent or human role-holder is active, staffed, authorized or has performed the review. Each review must be attributable and read back.

## 2. Blocker register

| ID | Priority | Blocker | Owner function | Restart / closure condition |
|---|---|---|---|---|
| OPS-B01 | P0 | Engine-specific lease, transaction, clock and failover semantics unknown | CTO | Ratified ADR-001 with documented provider/engine semantics |
| OPS-B02 | P0 | Destination-side fencing/idempotency/readback contracts absent | Destination owners + OPS | AUD9-02 contracts for every destination/operation |
| OPS-B03 | P0 | No runtime authority/dispatcher exists or is verified | CTO + Engineering | Authorized implementation and code/config evidence |
| OPS-B04 | P0 | No concurrency, crash, failover, restore or stale-worker test evidence | Engineering + OPS | Authorized reproducible tests PASS |
| OPS-B05 | P1 | RPO/RTO, workload, availability and geographic residency unresolved | CTO + CEO | Evidence-based requirements and CEO decision |
| OPS-B06 | P1 | Backup/PITR and epoch recovery strategy not proven | CTO + OPS | Tested recovery design and epoch monotonicity proof |
| OPS-B07 | P1 | No approved on-call/operator model or staffed digital role execution | COO / OPS | Explicit operator/agent capability, permissions and escalation proof |
| OPS-B08 | P1 | Trace retention, sink outage and reconstruction not implemented | Engineering + Security/Risk | Trace design, retention policy and tests |
| OPS-B09 | P1 | Manual intervention / break-glass controls not approved | Security/Risk + CEO | Least-privilege procedure, dual review, audit and revocation proof |
| OPS-B10 | P2 | Operational service objectives and alert thresholds unspecified | COO / OPS + CTO | SLO/SLI and alert matrix reviewed |

## 3. Homologation acceptance criteria

DIGITAL-OPS-01 may be marked HOMOLOGATED only when all applicable items have attributable evidence and readback:

- [ ] OPS accepts the lease lifecycle, renew/release, expiry and takeover procedures.
- [ ] CTO validates engine-specific transaction, clock, quorum and failover assumptions.
- [ ] Engineering supplies deterministic test scenarios and executable harness plan.
- [ ] Security/Risk approves trust boundaries, permissions, secrets, manual intervention and fail-closed controls.
- [ ] Orchestrator confirms dependency gates and traceability.
- [ ] AUD9-02 DestinationContracts exist per destination/operation and define idempotency, readback, visibility windows and no-effect proof.
- [ ] RPO/RTO, workload, availability, residency and cost constraints are resolved.
- [ ] Backup/PITR restore, epoch monotonicity, stale-worker rejection and trace reconstruction have passed authorized tests.
- [ ] Runbooks are exercised in an isolated non-production environment and results are retained.
- [ ] Open P0 blockers are zero; remaining P1/P2 blockers have accepted treatment and owners.
- [ ] CEO receives final evidence package and gives any reserved ratification/authorization.

## 4. Relationship to AUD9-01 and AUD9-02

- DIGITAL-OPS-01 is an operational review package contributing evidence to AUD9-01.
- AUD9-01 remains OPEN/BLOCKER until the architecture is implemented, tested, independently reviewed and ratified according to its completion matrix.
- AUD9-02 is independent and blocks autonomous dispatch until destination-specific effect and readback contracts are proven.
- A complete runbook or failure matrix does not itself prove runtime capability.

## 5. Current disposition

- Failure matrix: documented draft; not executed.
- Runbooks: documented draft; not exercised.
- Responsibility matrix: defined; actual role execution not verified.
- Homologation criteria: documented; not met.
- P0 blockers remain open.
- No live test, deployment, external side effect, purchase, provision, migration or production restart occurred.



## 6. Governance authority clarification — CEO Engineering Authority 001

The repository contains the CEO-approved record `docs/governance/CEO-ENGINEERING-AUTHORITY-001.md` (effective 2026-10-31). It explicitly establishes that until a CTO human or agent is formally created, designated and enabled, the CEO directly holds Engineering/CTO decision authority. Therefore the earlier checklist item “CTO validates...” must not be interpreted as a pending signature from a nonexistent/undesignated CTO or as a blocker requiring a new CEO approval.

For the current interim governance state:
- CEO performs the reserved technical decision/ratification function and remains final authority.
- A separate attributable OPS review is still required for operational acceptance.
- A separate attributable Security/Risk review is still required for independent control assessment.
- Engineering implementation/test evidence remains independently required; CEO authority does not convert design into proof.
- The Orchestrator may track dependencies but cannot self-attest independent reviews.

## 7. Review packet preparation — 2026-11-03

Prepared, committed and readback-verifiable review aids:
- `docs/reviews/DIGITAL-OPS-01-ATTRIBUTABLE-REVIEW-PACKET-v1.0.md`
- `docs/reviews/DIGITAL-SECURITY-01-INDEPENDENT-REVIEW-PACKET-v1.0.md`

Both packets define evidence scope, review questions, mandatory attributable response fields and explicit non-production limits. They are PREPARED only; they do not constitute review, attestation, staffing, role activation or homologation.

**Current review disposition:** CEO interim technical authority is established by the controlling authority record. OPS review = NOT RECEIVED. Security/Risk independent review = NOT RECEIVED. DIGITAL-OPS-01 remains NOT HOMOLOGATED; AUD9-01/AUD9-02 remain OPEN/P0.
