# AIO Digital Office — D1 Durable Storage Layer v0.1

**Status:** CODE IMPLEMENTED; CI VERIFIED 38/38; NO LIVE D1 DATABASE OR CLOUDFLARE ACCOUNT CONNECTED.  
**Branch:** `feat/dropbox-sync-engine-readonly-v0.1`  
**PR:** https://github.com/wfjajara/aio-hub/pull/7  
**Policy:** Cloudflare Free-only; no paid plan, no Neon, no production activation.

## Implemented artifacts

- `migrations/0001_dropbox_sync.sql`: D1 schema for per-account cursors/state, file manifest, idempotency ledger, account leases, snapshot generations/checkpoints, and append-only audit events.
- `src/adapters/d1-dropbox-stores.js`: Cloudflare D1 binding adapter exposing cursor store, manifest store, per-account lease, and token-scoped lease renewal (5-minute default TTL, renewed during page processing).
- `src/dropbox/cursor-worker.js`: cursor-reset recovery stages all recursive snapshot pages. Stale manifest entries are tombstoned only in the final snapshot page transaction; a partial snapshot cannot trigger tombstones.
- `test/d1-dropbox-stores.test.js`: adapter contract tests for D1 batch composition, validation-before-write, and final-page-only snapshot tombstoning.
- `test/cursor-reset-snapshot.test.js`: multi-page reset recovery test proving the finalization boundary.

## Test evidence

- GitHub Actions run **41932989496** (#59), job `unit-tests` SUCCESS; log readback: **38 passed, 0 failed, 0 skipped** on Node 20.
- Coverage includes interrupted snapshot resume from its last durable cursor checkpoint and token-scoped D1 lease renewal.
- These are offline contract/unit tests using a fake D1 binding, not a live D1 integration test.

## Integrity model

1. Each change page is committed with its manifest mutations, idempotency keys, cursor advancement, and audit event in one D1 `batch()` call. Cloudflare D1 batch provides transactional execution; a failed statement rejects the page commit.
2. Per-account leases use a conditional upsert and an unguessable lease token; release is token-scoped.
3. A cursor reset opens a new snapshot generation. Every page updates `seen_generation` and persists `last_cursor` in the snapshot row together with manifest changes and the account cursor. An interrupted snapshot resumes from that checkpoint; a newly reset checkpoint aborts the stale generation and starts a new one. Only the final page atomically tombstones older unseen manifest rows and marks the snapshot complete.
4. The Queue remains transport only. D1 is the intended durable state store.
5. Per-account lease has a 5-minute default TTL and is renewed before page fetch/commit; renewal fails closed if the lease token is lost. No in-memory fallback is introduced.

## Boundaries and remaining verification

- Tests use a fake D1 binding and validate adapter contracts; they do **not** prove a real Cloudflare D1 transaction, SQLite dialect compatibility in the deployed runtime, or live quota behavior.
- Migration has not been applied to any Cloudflare database.
- No Cloudflare account, D1 database, Queue, secrets, or webhook was provisioned or connected.
- Lease expiry is a bounded lock, not a distributed fencing guarantee for arbitrary external side effects. Current sync writes are confined to D1; future external side effects require fencing/idempotency at the destination.
- Backup/export, restore, queue-expiry replay, and offsite recovery remain unimplemented gates.
- Token refresh/OAuth, Dropbox sandbox integration, operational quota measurement, independent security review, CTO/security ratification, merge, and production activation remain blocked.

## Required verification before live use

- Apply migration only after explicit resource/account authorization and read back schema.
- Run integration tests against a real Free D1 database, including concurrent lock contention and forced failure between batch statements.
- Test reset snapshots across multiple pages and injected failures; verify no partial snapshot tombstones.
- Implement and test D1 export/restore and reconciliation independent of Queue retention.
- Verify quotas and workload headroom on Free tier.
- Obtain independent review and explicit CEO approval before merge or live activation.

## Test command

```sh
npm test
```
