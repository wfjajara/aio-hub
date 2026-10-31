# P0 Adapter & Destination Conformance Contract — 001

Status: IMPLEMENTATION CONTRACT / NOT A PRODUCTION APPROVAL
Scope: AUD9-01 Reservation & Fencing; AUD9-02 DestinationContract
Branch: feat/p0-blocker-resolution-isolated-001

## 1. Purpose

This contract defines the minimum evidence required before a concrete persistence adapter and a protected destination can be considered conformant. The in-memory reference model is not a conformant adapter and cannot pass these requirements by itself.

## 2. Atomic reservation and command acceptance

A concrete adapter MUST provide a single durable transaction that:

1. validates the command's tenant, operation, resource, authorization reference, and idempotency key;
2. locks or serializes access to the resource's reservation record;
3. rejects a live reservation owned by another worker;
4. allocates a fencing token strictly greater than every previously issued token for that resource;
5. persists command acceptance, reservation ownership/expiry/token, and outbox intent atomically;
6. commits all of the above or none of the above.

A uniqueness constraint or equivalent serialization mechanism MUST prevent two concurrent transactions from both accepting the same resource reservation. A process-local mutex, cache, or preflight read is insufficient.

## 3. Fencing at the protected effect boundary

The component that performs the irreversible or externally visible effect MUST validate the fencing token as part of the same atomic operation that commits the effect. The check MUST compare the supplied token with the highest accepted token for the resource and reject any lower token.

Checking the token only in the orchestrator or worker before making a network call is insufficient: a worker can become stale between that check and the effect. If a destination cannot enforce fencing atomically, it MUST be isolated behind a gateway/adapter that can enforce it, or the destination must remain unsupported for autonomous execution.

## 4. Durable worker claims and recovery

Worker claim MUST be durable and conditional. Claim ownership, claim expiry, attempt number, and dispatch state MUST survive process restart. Recovery MUST distinguish:
- never claimed;
- claimed but not dispatched;
- dispatch may have started;
- effect outcome confirmed;
- outcome unknown and requiring reconciliation.

Lease expiry alone MUST NOT authorize replay of a possibly dispatched operation. A recovered worker MUST reconcile the destination before any retry unless authoritative evidence proves no effect.

## 5. DestinationContract — required fields per destination AND operation

Every destination operation requires its own versioned contract with:

- destination and operation identifiers;
- authoritative system of record and identity of the readback authority;
- request schema, canonical payload digest, and idempotency-key scope;
- commit point and exact commit semantics;
- atomicity boundary and fencing enforcement location;
- consistency model and maximum readback/settlement window;
- authoritative readback query and evidence fields;
- partial-effect detection and compensation/manual-repair policy;
- timeout, transport failure, rate-limit, and server-error semantics;
- retry eligibility and maximum attempts;
- unknown/conflicting outcome handling;
- audit-log retention, correlation IDs, and operator escalation;
- contract version, owner, approval state, and conformance test evidence.

A generic connector-level statement is not sufficient; the contract is specific to each operation.

## 6. Canonical outcome rules

Only the following terminal/reconciliation outcomes are allowed:
- CONFIRMED_COMMITTED — authoritative destination readback proves the expected effect.
- CONFIRMED_NO_EFFECT — authoritative destination evidence proves the effect did not occur and cannot still complete asynchronously.
- PARTIAL_EFFECT — one or more intended effects occurred, but the complete operation did not.
- OUTCOME_UNKNOWN — evidence is insufficient or the destination may still complete the operation.
- CONFLICTING_EVIDENCE — authoritative sources disagree or evidence is internally inconsistent.

Timeout, connection reset, worker crash, lease expiry, HTTP error, empty search result, or eventual-consistency delay MUST NOT be treated as CONFIRMED_NO_EFFECT. Unknown and conflicting outcomes block automatic retry.

The executable reference model now checks that the evidence object classifies to the supplied outcome label. In production, this model-level check MUST be supplemented by provenance validation: evidence must be obtained from the configured authoritative readback authority, bound to the destination, operation, idempotency key, payload digest, and correlation ID, and protected against substitution or replay. A caller-supplied JSON object alone is not authoritative proof.

## 7. Required adapter and destination conformance tests

A concrete implementation MUST pass, with durable state and real transactional boundaries:

| ID | Scenario | Required result |
|---|---|---|
| AC-01 | Two simultaneous reservations for one resource | Exactly one accepted |
| AC-02 | Concurrent reservations for different resources | Both accepted without false conflict |
| AC-03 | Expired lease takeover | New strictly higher fencing token |
| AC-04 | Stale worker writes after takeover | Destination rejects effect atomically |
| AC-05 | Stale worker races takeover at commit boundary | No stale effect can commit |
| AC-06 | Crash before transaction commit | No command/reservation/outbox partial write |
| AC-07 | Crash after transaction commit, before response | Readback finds one accepted command and one outbox intent |
| AC-08 | Duplicate command/idempotency key, same payload | One logical intent; stable result |
| AC-09 | Same idempotency key, different payload/operation/destination | Hard conflict; no dispatch |
| AC-10 | Worker crash before dispatch | Safe durable reclaim |
| AC-11 | Worker crash after dispatch may have started | Reconcile first; no blind retry |
| AC-12 | Destination commits but response is lost | Readback returns CONFIRMED_COMMITTED |
| AC-13 | Destination proves no effect | CONFIRMED_NO_EFFECT; guarded retry creates a new attempt |
| AC-14 | Timeout/5xx/transport error without authoritative proof | OUTCOME_UNKNOWN; retry blocked |
| AC-15 | Partial destination effect | PARTIAL_EFFECT; repair/compensation path, no blind retry |
| AC-16 | Conflicting readback sources | CONFLICTING_EVIDENCE; manual resolution |
| AC-17 | Readback before consistency window closes | Remains unknown; scheduled reconciliation only |
| AC-18 | Process restart during claim/dispatch/reconciliation | State and attempt history preserved |
| AC-19 | Backup restore / failover / clock skew | Token monotonicity and uniqueness preserved |
| AC-20 | Tenant boundary and authorization mismatch | Rejected and audited |
| AC-21 | Replayed or substituted evidence | Rejected by provenance/binding checks |
| AC-22 | Repeated retry/reconciliation cycle | No duplicate logical effect; full audit trail |

Test evidence MUST include the engine/version, schema/migration hash, adapter build hash, destination contract version, test data, concurrency schedule, logs, readback results, and independent reviewer.

## 8. Required evidence package

Before AUD9-01 can close:
- selected engine and architecture ratified;
- durable adapter implementation and migrations;
- transaction/isolation strategy documented;
- protected effect boundary enforces fencing;
- AC-01 through AC-07, AC-10, AC-11, AC-18, AC-19 pass;
- independent review of race and crash behavior.

Before AUD9-02 can close:
- operation-specific DestinationContracts approved;
- authoritative readback adapters implemented;
- AC-08 through AC-17 and AC-20 through AC-22 pass;
- failure/reconciliation runbooks and audit retention verified;
- independent review of outcome classification and retry safety.

## 9. Current status and explicit non-claims

- This document is a conformance contract, not evidence that an adapter exists.
- No durable database adapter or protected destination has been implemented or connected.
- No database engine/provider is ratified by this document.
- No paid provisioning, production activation, external effect, or credential use is authorized.
- AUD9-01 remains OPEN / P0.
- AUD9-02 remains OPEN / P0.


## Evidence reconciliation — 2026-10-31 (branch implementation status)

The earlier statement that no durable database adapter exists is superseded for the current AIO Hub branch only: PostgreSQL migrations and a durable coordination adapter are present, and the contract-gated dispatch path has bounded PostgreSQL 18 integration coverage. At commit `c4ed59334ca46270193a833654ac5316289d09c3`, P0 Contract Tests, Runtime Tests and PostgreSQL 18 Integration all report SUCCESS.

The provider-neutral port and protected-destination sandbox remain conformance abstractions. The sandbox is process-local; the provider port itself does not supply network I/O, credentials, authenticated readback or destination-native atomic fencing. Google Drive transport currently exposes metadata READ-ONLY behavior and blocks mutation. Therefore AC-04/05/12/13 and the related remote destination proof obligations are not satisfied by these components.

AUD9-01 and AUD9-02 remain OPEN/P0. This conformance contract remains a specification and evidence checklist, not production approval. No provider, region, paid infrastructure, live external effect, merge or deployment is authorized.


## Evidence refinement — 2026-10-31 (durable recovery coordination)

For the current branch, durable recovery coordination is implemented beyond the pure reference model: migration `004_durable_recovery_ownership.sql` and PostgreSQL adapter methods persist recovery ownership, arbitrate leases with database time, reject stale generations, and permit release only after a terminal attempt outcome. The PostgreSQL 18 integration suite exercises authorization rejection, lease exclusion/takeover, stale-owner rejection, expiry during verification, terminal finalization through an injected test verifier, and ownership-history readback. A separate integration case reclaims an expired outbox claim under a replacement worker while confirming the accepted command remains singular.

This satisfies bounded durable coordination evidence, not all crash-recovery conformance criteria. No actual backup restore, independent epoch ceremony, live destination fencing, production identity authority or authenticated provider readback is established. AC-04/05/12/13 and the full recovery/restore proof obligations remain open pending a concrete destination implementation and destructive recovery evidence. No production approval is implied.
