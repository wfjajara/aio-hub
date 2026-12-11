# N4 — Provider / Destination Decision Brief 001

**Status:** TECHNICAL ASSESSMENT / CANDIDATE RECOMMENDATION — NOT RATIFIED  
**Date:** 2026-10-31  
**Milestone:** External Destination Conformance & Recovery Validation  
**Related gates:** AUD9-01 OPEN/P0; AUD9-02 OPEN/P0

## 1. Executive decision

**Recommended first conformance candidate: Amazon DynamoDB, for one isolated structured-record operation only.** This is a technical recommendation, not provider selection, account provisioning, credential authorization, or production approval. CEO ratification is still required before any AWS account connection, paid resource creation, or live test.

The first pilot should not be a general file-sync integration. It should be a narrowly scoped protected-record write/readback operation in a dedicated test table, where the destination itself can atomically enforce a monotonic fencing generation and persist the effect receipt.

## 2. Why this candidate

DynamoDB supports conditional PutItem, UpdateItem, and DeleteItem operations: a condition expression is evaluated against the current item state and the write fails when the condition is false. Its TransactWriteItems groups multiple actions into an all-or-nothing transaction. These primitives can support a destination-side fencing protocol when the fence registration and effect record are designed on the same authoritative item/transaction boundary.

Important: DynamoDB does not automatically provide the AIO Hub fencing protocol. The adapter must implement it correctly and prove it with race tests. A suitable protocol is:

1. A newly authorized generation registers its monotonic fence at the destination before dispatch is enabled.
2. Registration conditionally advances highest_fence only when the supplied generation is greater than the stored generation.
3. The effect write condition requires highest_fence to equal the caller's generation and binds the operation/idempotency key/payload digest.
4. The effect receipt is written atomically with the relevant destination-side state transition.
5. Readback uses a strongly consistent read where supported and verifies the exact operation, key, digest, generation, and terminal state.
6. A duplicate retry returns the prior matching receipt; changed intent is rejected. Unknown outcomes are reconciled before retry.

A stale worker's write must fail after a newer generation has been registered. The new worker must not be allowed to dispatch before destination fence registration succeeds. Tests must also cover the race where a stale write arrives before registration; the system must define the destination's linearization point and never claim a stronger guarantee than the evidence supports.

## 3. Candidate comparison

| Candidate | Existing branch / user context | Relevant provider primitive | N4 suitability |
|---|---|---|---|
| Amazon DynamoDB | No adapter or account connection evidenced in this branch | Conditional writes and atomic multi-item transactions | **Best technical candidate** for a structured test record with destination-side conditional fencing |
| Amazon S3 | No adapter or account connection evidenced | Conditional object writes using If-Match / If-None-Match; bucket policies can enforce conditions | Strong for immutable object creation and compare-and-swap; ETag conditions alone are not a monotonic fencing-token protocol |
| Dropbox | Existing connected Dropbox app tools are available outside this repository; no provider adapter in branch | Upload endpoint returns revision IDs; files.content.write required; revision can detect conflicts | Useful later for file/document workflows, but no demonstrated destination-native monotonic fencing in the reviewed upload contract |
| Google Drive | Branch has a metadata-only READ_ONLY client; live OAuth/API verification still pending | API supports create/update/resumable uploads and pre-generated IDs for safe retry of some file creation cases | Not suitable as first protected-write destination: current branch intentionally blocks mutation and has only metadata-read scope |

## 4. Important distinctions

- Conditional write / compare-and-swap is not automatically equivalent to monotonic fencing.
- Idempotency is not exactly-once execution by itself.
- A successful HTTP response is not authoritative commit proof without a bound readback.
- Provider revision IDs, ETags, or file IDs are not automatically fencing generations.
- A separate fence-state object and effect object can introduce a race unless their relationship is atomic or the protocol explicitly gates dispatch on a durable destination-side fence registration.
- A protected gateway may be used only if it is itself the atomic effect boundary and is independently tested; an orchestrator-side preflight check is insufficient.

## 5. Proposed minimal pilot contract (DynamoDB candidate)

**Operation:** PUT_PROTECTED_TEST_RECORD  
**Resource boundary:** one dedicated test table and a CEO-approved test partition/key prefix; no business/customer data.  
**Authoritative system of record:** the selected DynamoDB table.  
**Identity:** least-privilege runtime principal restricted to the test table and required read/write actions.  
**Idempotency:** unique operation key plus canonical payload SHA-256.  
**Fencing:** monotonic fence_generation stored and enforced by conditional destination writes; dispatch disabled until registration acknowledgement.  
**Effect receipt:** destination item contains operation ID, idempotency key, digest, fence generation, terminal state, and correlation ID.  
**Readback:** authoritative item read; verify exact field bindings and reject missing/mismatched evidence.  
**Retry:** only after authoritative reconciliation; UNKNOWN blocks automatic retry.  
**Cleanup:** test-only records, explicit retention and cleanup policy; no destructive cleanup until separately authorized.

This proposal is a test design, not a statement that AWS is configured or that these guarantees have been implemented.

## 6. Required conformance tests before any gate closure

- Older generation cannot register after a higher generation.
- Old worker cannot commit after newer generation registration.
- Concurrent registration for same resource yields one monotonic winner.
- Effect write is atomic with receipt and generation check.
- Duplicate same-key/same-digest request resolves to one logical effect.
- Same key with changed digest or operation is rejected.
- Lost response followed by readback returns the existing receipt, not a duplicate.
- Timeout/5xx with no authoritative readback remains UNKNOWN and blocks retry.
- Crash before registration, after registration, before effect, during effect, and after effect/before response preserve a reconcilable state.
- Backup restore and failover do not regress the highest accepted generation.
- Strongly consistent readback and evidence provenance are validated.
- IAM policy prevents writes outside the dedicated test table/prefix.

The harness's AC-01..AC-22 registry can be reused, but real provider-specific execution evidence and independent review are required. The evaluator itself does not execute or authenticate provider tests.

## 7. Alternatives and reasons not selected first

### S3

S3 conditional writes provide valuable compare-and-swap semantics: If-None-Match prevents creating over an existing key and If-Match checks the current ETag. Bucket policies can require conditional headers. This is an excellent later candidate for immutable artifacts and file payloads. However, ETag equality is not a monotonic generation check; a complete fencing design needs additional atomic state/protocol and must avoid a split-object race.

### Dropbox

Dropbox file upload requires the files.content.write scope and returns a file revision (rev) that can detect file changes/conflicts. That is useful for version-aware file workflows. The reviewed API contract does not establish atomic monotonic fencing at the external effect boundary. Keep Dropbox as a later document/file destination candidate, not the first P0 fencing proof.

### Google Drive

The existing AIO Hub integration is intentionally metadata-only READ_ONLY. The code/documented scope blocks mutation; live OAuth verification has not occurred. Keep it read-only until a separately approved write contract and security review exist.

## 8. Cost, account, and security gates

No AWS account, region, billing arrangement, or existing DynamoDB resource was verified during this assessment. No pricing estimate is asserted. Before provisioning, obtain:
- CEO approval for provider, region, table design, and test operation;
- explicit budget ceiling and cost estimate from current AWS pricing;
- approved account/tenant and least-privilege identity plan;
- secure credential delivery outside chat/source control;
- retention, encryption, logging, and cleanup policy.

If these prerequisites are not approved, continue with local contract tests only. Do not create paid infrastructure or request secrets in chat.

## 9. Decision requested

CEO decision required before live work:

**Approve Amazon DynamoDB as the candidate provider for a single isolated structured-record conformance pilot, subject to a separate cost/account/region/permissions approval before provisioning?**

Possible outcomes:
- APPROVE CANDIDATE ONLY — proceed to detailed adapter design and non-live tests; no account access/provisioning.
- REQUEST ALTERNATIVE — compare another provider or a different protected-effect boundary.
- DEFER — continue local-only conformance work.

Until a decision is recorded, no provider is ratified; AUD9-01 and AUD9-02 remain OPEN/P0.

## 10. Primary references

- AWS DynamoDB conditional expressions: https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Expressions.ConditionExpressions.html
- AWS DynamoDB transactions: https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html
- AWS DynamoDB read/write operations and conditional-write semantics: https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/read-write-operations.html
- AWS S3 conditional writes: https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html
- AWS S3 enforcement of conditional writes: https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes-enforce.html
- Dropbox API file upload: https://docs.dropboxapi.com/dropbox-api/api-reference/user-endpoints/files/upload
- Google Drive API upload: https://developers.google.com/workspace/drive/api/guides/manage-uploads
