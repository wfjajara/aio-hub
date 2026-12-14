# AIO Hub — Coordination and Dispatch Architecture

- **Status:** PRELIMINARY LOGICAL ARCHITECTURE — DRAFT — NOT RATIFIED
- **Version:** 0.1
- **Date:** 2026-10-30
- **Related ADR:** [ADR-002 - Coordination Authority, Reservations, Fencing and Dispatch](../decisions/ADR-002-coordination-reservation-fencing.md)

## 1. Purpose

Describe the minimum logical boundaries required to make coordinated execution safe. This is a conceptual architecture, not a deployed topology, selected stack, or implementation specification.

## 2. Logical flow

```text
CEO / Authorized Request
          |
          v
Central Orchestrator
          |
          v
Coordination Authority <----> Durable Reservation / Fencing State
          |
          | authorized intent only
          v
Transactional Outbox
          |
          v
Dispatcher -- revalidate current owner + fencing --> Destination Adapter
                                                        |
                                                        v
                                                External Destination
                                                        |
                                                        v
                                      Authoritative Readback / Reconciliation
                                                        |
                           +----------------------------+------------------+
                           |                                               |
                           v                                               v
                    Confirmed outcome                            Unknown / partial /
                                                                  conflicting outcome
                           |                                               |
                           v                                               v
                     Close attempt                              Block + human escalation

Execution Trace records correlated events across the flow; it is not the ownership authority.
```

## 3. Component responsibilities

| Component | Responsibility | Must not do |
|---|---|---|
| Central Orchestrator | Interpret approved work, coordinate stages, apply governance gates | Bypass reservation authority or self-approve restricted actions |
| Coordination Authority | Own durable reservation, owner, lease, fencing generation and dispatch state | Delegate truth to worker-local memory or queue ordering |
| Worker / Executor | Execute bounded work while current reservation remains valid | Self-assign ownership or dispatch with stale token |
| Outbox | Persist intent atomically with local authorization state | Claim that a remote effect occurred |
| Dispatcher | Re-check authoritative owner/token immediately before send | Trust a stale message or cached token |
| Destination Adapter | Apply destination-specific idempotency/fencing/readback contract | Infer success or absence from timeout |
| Reconciliation | Classify confirmed, partial, unknown, or conflicting outcomes | Convert unknown to no-effect without authoritative proof |
| Execution Trace | Preserve event correlation, timestamps, actor, evidence and outcomes | Replace the durable coordination authority |

## 4. Critical boundaries

1. **Reservation boundary:** one atomic, durable authority grants ownership.
2. **Dispatch authorization boundary:** dispatch intent becomes possible only after a durable authorization transition.
3. **Delivery boundary:** the dispatcher validates current fencing; the destination must enforce fencing or sufficient idempotency.
4. **Outcome boundary:** destination readback determines whether an effect committed, partially committed, did not occur under a complete contract, or remains unknown.
5. **Recovery boundary:** failover/restore/replay cannot resurrect stale owners or tokens.

## 5. State handling

- Before any dispatch can be possible, recovery may be considered only when durable local state proves no dispatch was authorized, queued, or released.
- Once dispatch may have occurred, a timeout or missing response means OUTCOME_UNKNOWN.
- OUTCOME_UNKNOWN requires destination reconciliation and blocks automatic retry.
- Unsupported destinations require manual controlled execution or remain blocked.
- Any uncertainty in authority, lease, token, quorum, or readback fails closed.

## 6. Governance and implementation boundary

The Central Orchestrator remains the only orchestrator. Jarvis is an assistant interface and cannot replace the Orchestrator or approve critical actions. CEO approval remains required for reserved strategic, financial, legal, risk, privacy, permission, external-publication, and other high-impact decisions.

This architecture document and its commit do not authorize implementation, paid infrastructure, credentials, integrations, tests against live systems, data migration, deployment, or production operation.

## 7. Open work

- CTO: inventory actual authorized infrastructure and compare concrete engines/providers.
- Engineering: produce sequence diagrams, commit-boundary matrix, and test oracles.
- OPS / Central Orchestrator: review lifecycle, retry, recovery, and escalation.
- Security/Risk: review trust boundaries and fail-closed behavior.
- Destination owners: provide concrete DestinationContracts under AUD9-02, separately.
- Independent audit: re-evaluate blockers only after evidence is available.

## 8. Current status

Logical architecture drafted. No stack selected, no schema ratified, no runtime verified, no tests executed, and no deployment performed.
