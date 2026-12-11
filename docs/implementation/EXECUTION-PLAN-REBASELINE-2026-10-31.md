# Integrated Execution Rebaseline — 2026-10-31

## Executive authority
CEO directly holds interim Engineering/CTO decision authority until formal CTO designation. Program scope and execution order are approved. Do not request a nonexistent CTO sign-off.

## Inventory and traceability
- Preserve historical branches and PRs.
- Use the P0 reference implementation as domain/test knowledge, not as proof of durable runtime.
- Maintain separate states: documented, approved, implemented, tested, verified, closed.
- Every test record includes exact commit, environment, runtime, command, result and evidence readback.

## Delivery sequence
1. Canonical inventory and requirements reconciliation.
2. Office / Hub / Portal boundaries and API contracts.
3. AUD9-01 durable reservation and fencing.
4. AUD9-02 destination contracts, evidence and reconciliation.
5. Governance contracts: identity, policy, approval, audit, evidence and integration.
6. Hub Vertical Slice 001.
7. Portal authentication slice and Office command/dashboard projection.
8. End-to-end conformance, security, operations and QA.
9. Internal pilot release after readiness.

## Immediate implementation delivered in this branch
- PostgreSQL 18 reference schema.
- Durable command/reservation/outbox adapter.
- Fail-closed restore state and dispatch authority re-check.
- Office/Hub/Portal boundaries and versioned integration contract.
- Vertical Slice 001 acceptance checklist and test plan.

## Open proof obligations
- Apply migration to actual PostgreSQL 18 and record database version/checksum.
- Execute Node test suite against exact branch snapshot.
- Run real concurrency, crash, restore, epoch-rotation and lease-recovery tests.
- Obtain real destination owner/identity and operation-specific DestinationContracts.
- Implement authenticated Portal and independent Office/Hub authorization.
- Run full integrated test, security review and operational readiness.
- Record CEO pilot release disposition only after evidence.

## No false completion
No database service, cloud provider, region, paid resource, credential, external integration, production data, deployment or pilot was created or activated by this branch. AUD9-01/02 remain OPEN/P0 until technical evidence is produced and independently read back.
