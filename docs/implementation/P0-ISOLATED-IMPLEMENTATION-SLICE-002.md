# P0 Isolated Implementation Slice 002 — Adapter Ports & Outbox

**Workstream:** AUD9-01 / AUD9-02  
**Branch:** `feat/p0-blocker-resolution-isolated-001`  
**Scope:** database-neutral reference contracts; no database engine, hosting, external destination, or paid infrastructure selected.

## Delivered

- Explicit execution envelope requiring command, tenant, operation, resource, owner, fencing token, idempotency key, and authorization reference.
- Deterministic idempotency key scoped by tenant, operation, and command.
- Database-neutral adapter port contract for reservation, renewal, outbox insert/claim, atomic result persistence, and authoritative destination readback.
- Outbox reference state machine with legal transitions, duplicate-intent handling, conflict on key reuse with changed intent, and conservative retry gate.
- Additional 11 tests authored for these invariants.

## Critical transaction boundary

A concrete persistence adapter must make command acceptance, reservation ownership, and outbox insertion atomic in one transaction. Dispatch must re-check authorization and use a fencing token that the protected destination itself validates. A process-local preflight check is not sufficient to close the stale-worker race.

## Evidence boundary

The ports and outbox are executable reference logic only. They do not implement a durable repository, database transaction, worker queue, dispatcher, destination adapter, or authoritative readback. The in-memory state machine is not evidence of crash durability or multi-process correctness.

The next implementation requires a ratified database/runtime decision. PostgreSQL 18 remains an unratified candidate; this slice deliberately avoids engine-specific migrations or provisioning.

## Test status

The tests are committed as source. They must be run in an isolated Node.js 20+ environment and the exact output recorded before claiming execution. No CI result is implied.

## Status

- Slice 002 source: implemented in isolated branch.
- AUD9-01: OPEN / P0.
- AUD9-02: OPEN / P0.
- Production, external effects, paid services: not activated or authorized.
