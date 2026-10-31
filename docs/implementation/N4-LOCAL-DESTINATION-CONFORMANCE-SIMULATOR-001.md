# N4 — Local Destination Conformance Simulator 001

**Status:** IMPLEMENTED AS A LOCAL TEST SIMULATOR — NOT A DYNAMODB EMULATOR  
**Provider candidate:** Amazon DynamoDB (candidate-only approval)  
**Commit scope:** local code and tests only  
**Gates:** AUD9-01 OPEN/P0; AUD9-02 OPEN/P0

## Purpose

Provide a deterministic, in-process test double for the N4 fencing protocol. It exercises protocol expectations and failure classifications without AWS access.

## Implemented behavior

- Monotonic fence generation registration; exact same owner/epoch registration is idempotent.
- Dispatch remains blocked until generation readback confirmation.
- Effect-boundary fence validation.
- Idempotency binding to resource, operation, generation, owner, epoch, and canonical payload digest.
- Duplicate receipt reconciliation and changed-intent conflict.
- Simulated lost response after commit and unresolved outcome before commit.
- Unknown outcomes block blind retries.
- Snapshot restore closes dispatch until independent epoch and prior-owner invalidation proof is supplied.
- Explicitly local-only implementation with no network, SDK, credential, IAM, or table-provisioning methods.

## Important limitations

The simulator uses synchronous in-process state. It is not a DynamoDB emulator, does not model DynamoDB's transaction scheduler or serializable isolation, does not prove cross-process concurrency, crash durability, AWS throttling, transaction cancellation details, or real consistent-read behavior. Tests are deterministic protocol simulations only.

The race tests validate the documented linearization boundary by ordering local operations: an old effect may commit before a newer fence registration; after the newer registration is accepted and confirmed, old-generation effects are rejected. This is not provider evidence.

## Validation

Run locally with Node.js 22:

`node --test tests/p0/dynamodb-fencing-conformance-simulator.test.mjs`

The test suite must be run in CI against the exact commit before this work is considered CI-validated. AUD9-01 and AUD9-02 remain OPEN/P0 pending real provider conformance, restore/epoch proof, and independent review.

## Non-authorization

No AWS account discovery, OAuth, credentials, IAM, table creation, paid usage, live requests, external mutations, merge, or deployment is authorized by this implementation.
