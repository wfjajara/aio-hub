# N4 — DynamoDB Fencing Protocol Design 001

**Status:** DESIGN BASELINE FOR NON-LIVE IMPLEMENTATION — NOT A LIVE ADAPTER  
**Date:** 2026-10-31  
**Decision authority:** CEO candidate-only approval recorded in PR #4  
**Provider:** Amazon DynamoDB (approved candidate only)  
**Gates:** AUD9-01 OPEN/P0; AUD9-02 OPEN/P0

## 1. Purpose and boundary

This document translates the approved candidate decision into a testable, provider-specific protocol for one isolated structured-record operation:

`PUT_PROTECTED_TEST_RECORD`

The first implementation target is a local fake adapter and deterministic contract/race tests. It MUST NOT connect to AWS, accept AWS credentials, provision a table, perform live network I/O, or write external data.

This design does not ratify a production provider, region, account, table, budget, IAM policy, or live integration. Those require separate CEO approval.

## 2. Protocol invariants

1. **Monotonic authority:** for a resource, the accepted destination fence generation never decreases during normal operation.
2. **Registration before dispatch:** a worker generation is not dispatch-eligible until destination fence registration has succeeded and been read back/confirmed.
3. **Destination-enforced stale rejection:** every effect transaction checks the current fence item at the destination boundary; an orchestrator-side preflight check alone is insufficient.
4. **Atomic effect receipt:** the protected record and its receipt are committed as one logical destination transaction.
5. **Durable idempotency:** one idempotency key binds exactly one resource, operation, generation, and canonical payload digest. Reuse with changed intent is a hard conflict.
6. **Unknown is not failure:** timeout, connection loss, cancellation, or ambiguous service response remains `OUTCOME_UNKNOWN` until authoritative readback resolves it.
7. **No blind retry:** an unresolved outcome blocks another effect attempt. Reconciliation precedes retry.
8. **Restore safety:** restoring an older data snapshot must not silently re-enable dispatch with a regressed fence. Recovery requires a separately controlled epoch/generation reconciliation gate.

## 3. Minimal single-table item model

Use one dedicated table in a future approved single AWS account and Region. The following is a logical key design only; it is not a provisioned schema.

| Item kind | Partition key | Sort key | Required attributes |
|---|---|---|---|
| Fence authority | `PK=RESOURCE#<resourceId>` | `SK=FENCE` | `highestFence`, `ownerId`, `authorityEpoch`, `updatedAt` |
| Protected effect receipt | `PK=RESOURCE#<resourceId>` | `SK=EFFECT#<idempotencyKey>` | `operationId`, `operation`, `idempotencyKey`, `payloadDigest`, `fenceGeneration`, `ownerId`, `terminalState`, `correlationId`, `payload`, `createdAt` |

The pilot's protected business effect is deliberately limited to creation of a structured test-record item. No arbitrary file mutation, customer data, payment, campaign, or external business action is in scope.

The idempotency key must be collision-resistant and scoped to the resource and operation. The canonical payload digest is SHA-256 over a deterministic JSON representation. The receipt stores enough immutable fields to compare a retry against the original intent.

## 4. State transitions and operations

### 4.1 Register a generation

Input: `resourceId`, strictly positive monotonic `fenceGeneration`, unique `ownerId`, `authorityEpoch`.

Perform a conditional `UpdateItem` on the fence authority item. The update may advance `highestFence` only when the submitted generation is greater than the stored generation. An idempotent re-registration of the exact same generation is allowed only when both `ownerId` and `authorityEpoch` match the already registered values. A lower generation, or equal generation with a different owner/epoch, is rejected.

The coordinator must allocate generations monotonically. Wall-clock timestamps are not fencing tokens. A local process counter is not a distributed authority.

After a successful registration response, perform an authoritative `GetItem` with `ConsistentRead=true` and verify resource, generation, owner, and epoch. Dispatch remains blocked until this verification succeeds. A lost registration response is reconciled by readback; do not allocate a replacement generation merely because the response was lost.

### 4.2 Commit a protected effect

Use one `TransactWriteItems` request containing exactly:

- `ConditionCheck` on the fence authority item: `highestFence = :generation AND ownerId = :owner AND authorityEpoch = :epoch`.
- `Put` of the protected effect/receipt item, with `attribute_not_exists(PK)` (or equivalent key-absence condition).

The two actions target different items. DynamoDB does not allow two actions in one transaction to target the same item. The transaction is the destination-side linearization point for the effect and its receipt.

The fence item is intentionally shared with generation registration. The transaction's condition check and concurrent registration update must be exercised under adversarial concurrency. DynamoDB documents serializable isolation between transactional operations and standard `PutItem`/`UpdateItem`/`DeleteItem` writes; this is the provider primitive on which the race protocol relies. A successful local fake test is not proof of this provider guarantee.

### 4.3 Duplicate and changed-intent handling

If the conditional receipt `Put` fails because the idempotency key already exists, read the existing receipt consistently:

- Same resource, operation, idempotency key, payload digest, generation, and owner: return the original receipt as `DUPLICATE_RECONCILED`; do not create another effect.
- Any changed binding: return `IDEMPOTENCY_KEY_REUSE_CONFLICT`.
- Receipt not found or readback unavailable after an ambiguous transaction result: preserve `OUTCOME_UNKNOWN`; block retry and escalate/reconcile.

The DynamoDB transaction client request token may help deduplicate identical request submissions within its documented idempotency window, but it is not the durable idempotency ledger. The effect receipt item is the durable record.

### 4.4 Authoritative readback

Read the receipt item with `ConsistentRead=true`. Verify exact equality for resource, operation, idempotency key, digest, generation, owner, authority epoch, correlation ID, and terminal state. Missing or mismatched fields are not success.

Do not infer commit from an HTTP 2xx, SDK return, transaction request ID, or a locally generated receipt. The destination item is the authoritative evidence for this narrow pilot operation.

## 5. Race and failure semantics

| Scenario | Required outcome |
|---|---|
| Generation 12 registers before stale generation 11 effect transaction | Stale transaction condition fails; no effect receipt |
| Generation 11 effect transaction commits before generation 12 registration | Effect is ordered before the newer registration and is valid under the serialization order; after registration commits, generation 11 cannot commit another effect |
| Registration and stale effect race on the same fence item | Provider serializable ordering decides one order; test both outcomes and assert no stale effect commits after generation 12 registration |
| Two owners try to register the same generation | At most one owner/epoch binding succeeds; other is rejected |
| Same key and same intent submitted twice | One durable receipt; later call reconciles to that receipt |
| Same key with different digest or operation | Hard conflict; no second receipt |
| Transaction response is lost | Read back receipt; matching receipt means committed, absent/unavailable remains unknown |
| Timeout/5xx and no authoritative readback | Unknown; no automatic retry |
| Process crashes after registration but before effect | Generation remains registered; recovery may continue only after ownership/fence revalidation |
| Process crashes after effect commit but before response | Readback returns the existing receipt; no duplicate effect |
| Backup restore may regress fence item | Dispatch stays disabled until independent epoch/generation reconciliation proves the restored authority is not stale |

A key distinction: a stale effect that serializes *before* the newer fence registration may commit. The guarantee is not that a stale worker can never commit once a new generation has merely been requested; it is that it cannot commit after the newer fence registration has taken effect at the destination. The registration commit/readback is the explicit linearization boundary.

## 6. Fake adapter and local test requirements

The local fake must model item-level serialization, not merely perform an in-memory preflight comparison. Tests must include deterministic barriers or controlled scheduling for:

- stale effect wins before newer registration;
- newer registration wins before stale effect;
- both operations contend concurrently;
- same-generation owner conflict;
- idempotent registration retry;
- same-key/same-digest replay;
- same-key/changed-digest conflict;
- lost response after commit followed by readback;
- unknown response before commit with readback unavailable;
- crash after fence registration;
- crash after receipt commit;
- attempted dispatch before registration readback;
- attempted retry while outcome remains unknown;
- restored snapshot with a lower fence and a blocked dispatch gate.

The current `InMemoryProtectedDestination` is useful as a basic stale-token/effect-boundary reference, but it is process-local and does not model DynamoDB transaction isolation or durability. Extend or wrap it only if the new fake preserves this distinction and has explicit concurrency semantics. Do not relabel the current sandbox as a DynamoDB emulator.

## 7. Recovery, backup, and epoch limitation

A backup restore can roll back the fence record if the backup predates a newer accepted generation. A single restored table cannot prove that its own fence value is still globally highest.

Therefore, recovery after restore must remain fail-closed until one of these separately designed controls is proven:
- an independent durable monotonic epoch authority outside the restored snapshot; or
- a controlled re-bootstrap that invalidates all pre-restore worker leases and advances the authority epoch beyond every generation that could have been issued before the restore.

This design does not yet choose or implement that independent authority. It is an explicit unresolved proof obligation for AUD9-01/AUD9-02. No automatic restore/failover success claim is allowed.

## 8. Required tests and evidence before any live request

**Local stage**
- Deterministic unit and contract tests for all cases in section 6.
- Race tests prove the documented linearization rule.
- Failure injection proves unknown outcomes block retries.
- Test reports identify fake-adapter tests as local simulations only.

**Provider conformance stage (not authorized yet)**
- Execute the same scenarios against a dedicated approved test table.
- Record request correlation IDs, exact operation inputs (with secrets redacted), response classifications, consistent readbacks, and immutable evidence hashes.
- Verify IAM cannot write outside the approved test table and key prefix.
- Validate retry, transaction conflict, throttling, timeout, and lost-response behavior.
- Independently review the evidence and adapter implementation.

**Restore stage**
- Prove epoch recovery independently of the restored snapshot.
- Prove all pre-restore owners/workers are fenced out.
- Keep the gate OPEN if any stale-generation path remains possible.

## 9. Explicit non-authorizations

This design authorizes no AWS account discovery, account linking, OAuth, credential exchange, IAM creation, table provisioning, paid usage, live test, data migration, destructive cleanup, merge, or deployment. It does not close AUD9-01 or AUD9-02.

## 10. Official provider references

- DynamoDB transaction isolation and conflict semantics: https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html
- TransactWriteItems atomic operations and item-target restrictions: https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_TransactWriteItems.html
- Conditional expressions: https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Expressions.ConditionExpressions.html
- Consistent reads: https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.ReadConsistency.html

