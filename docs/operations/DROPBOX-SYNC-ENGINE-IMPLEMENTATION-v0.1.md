# AIO Digital Office — Dropbox Sync Engine v0.1

**Status:** ISOLATED CODE SCAFFOLD; Cloudflare Worker receiver implemented in source; CI validation pending; NOT CONNECTED; NOT DEPLOYED.  
**Branch:** feat/dropbox-sync-engine-readonly-v0.1  
**Draft PR:** https://github.com/wfjajara/aio-hub/pull/7  
**Mode:** read-only-first; no Neon; no production credentials.

## Implemented

- Dropbox webhook GET challenge response.
- Existing Node/Vercel webhook receiver with HMAC-SHA256 signature validation and constant-time digest comparison.
- Cloudflare Workers module receiver using Web Crypto (no Node built-ins), raw-body HMAC verification, constant-time byte comparison, payload size cap, account-ID deduplication, and Queue binding injection.
- Wrangler configuration template with no secrets or external resource bindings.
- Vercel Node request adapter that preserves the raw body for signature verification.
- Dropbox API list_folder and list_folder/continue read client with auth-failure classification.
- Deterministic SHA-256 idempotency key for account/cursor/file/revision/tag.
- Durable-queue adapter contract that intentionally fails closed until configured.
- Cursor worker contract with recursive bootstrap, pagination, account lock, atomic page/cursor persistence contract, and cursor-reset reconciliation.
- Versioned JSON notification schema.
- Offline Node test suite and GitHub Actions workflow.

## Test evidence

- Previous baseline: 19 tests passed, 0 failed, 0 skipped (local Node 22.16.0 and GitHub Actions run 41930912024).
- New Cloudflare Worker test file adds 11 cases: challenge, missing challenge, method rejection, fail-closed configuration, valid HMAC and deduplication, invalid HMAC, malformed JSON, malformed accounts, Queue failure, oversized body, and direct handler invocation.
- CI for this Cloudflare adapter change is pending; do not report the new tests as passed until a completed Actions run is read back.
- Unit tests do not constitute Dropbox sandbox integration, live API validation, Cloudflare deployment, or independent security review.

## CEO decision — FREE-ONLY / Cloudflare Free candidate accepted (2026-11-04)

- Cloudflare Workers Free + Queues + D1 is the accepted free platform candidate for the next implementation phase.
- Paid plans, upgrades, paid trials, subscriptions, and financial commitments remain **NOT AUTHORIZED**. Any paid upgrade requires a separate evidence-based dossier and explicit CEO approval.
- Use only free resources already available and open-source tools. If a free tier cannot meet security, integrity, durability, or recovery requirements, pause only the dependent function; do not weaken controls.
- Cloudflare account access/provisioning is not available through the connected tools in this execution. No Cloudflare resource has been created, connected, or deployed.
- The 24-hour Free Queue retention means the queue is transport, never the source of truth. Durable manifest/cursor/audit persistence, reconciliation, offsite export, and recovery after queue expiry must be proven before production.

## Safety constraints

- No file content is downloaded or copied by this scaffold.
- No Dropbox token, app secret, account identifier, or production dataset is committed.
- The Cloudflare receiver returns 503 for POST until DROPBOX_APP_SECRET and a durable Queue binding are configured.
- The existing Vercel route continues to fail closed until its durable queue adapter and DROPBOX_APP_SECRET are configured.
- The cursor worker requires a durable manifest store and per-account lock adapter; no in-memory fallback is provided.
- No automatic destination writes, deletes, moves, canonical promotions, or cross-project merges.
- No production deployment or live webhook activation is performed.

## Remaining implementation gates

1. Implement and test D1 schema/adapters for cursor, manifest, idempotency, durable account lock, and audit; ensure cursor advancement occurs only after durable page persistence.
2. Make cursor-reset snapshot reconciliation safe across all pages; never tombstone entries from a partial snapshot.
3. Add recovery/replay path independent of the 24-hour Queue retention; define and test offsite D1 export/restore.
4. Validate Free-tier quotas against actual workload and growth, including retries and Queue operation accounting.
5. Confirm Dropbox app ownership, OAuth/token refresh, least-privilege scopes, and account/namespace coverage.
6. Run controlled sandbox tests with a test Dropbox app and real Free backend; verify challenge, HMAC, pagination, retries, reset, revocation, concurrency, and independent readback.
7. Obtain CTO/security ratification and independent code review before any merge or live activation.
8. Obtain explicit CEO approval before production deployment or live webhook activation.

## Test command

```sh
npm test
```

Tests use Node's built-in test runner and do not require external credentials or network access.
