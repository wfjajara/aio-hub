# AIO Digital Office — Dropbox Sync Engine v0.1

**Status:** IMPLEMENTED AS AN ISOLATED CODE SCAFFOLD; LOCAL UNIT TESTS PASS; NOT CONNECTED; NOT DEPLOYED.  
**Branch:** feat/dropbox-sync-engine-readonly-v0.1  
**Draft PR:** https://github.com/wfjajara/aio-hub/pull/7  
**Mode:** read-only-first; no Neon; no production credentials.

## Implemented

- Dropbox webhook GET challenge response.
- HMAC-SHA256 signature validation using constant-time digest comparison.
- Vercel Node request adapter that preserves the raw body for signature verification.
- Notification payload validation and account-ID deduplication.
- Dropbox API list_folder and list_folder/continue read client with auth-failure classification.
- Deterministic SHA-256 idempotency key for account/cursor/file/revision/tag.
- Durable-queue adapter contract that intentionally fails closed until configured.
- Cursor worker contract with recursive bootstrap, pagination, account lock, atomic page/cursor persistence contract, and cursor-reset reconciliation.
- Versioned JSON notification schema.
- Offline Node test suite and GitHub Actions workflow.

## Local test evidence

- Runtime: Node.js v22.16.0.
- Command: npm test.
- Result: **19 passed, 0 failed, 0 skipped**.
- Scope: isolated local test workspace populated from the feature-branch source readback. Tests exercise webhook challenge/signature/payload/queue failure, Node request adaptation, Dropbox API request/auth handling, cursor pagination/reset recovery, and idempotency.
- This is local unit-test evidence, not a GitHub Actions run, Dropbox sandbox integration, live API test, or independent review. No Actions run is currently visible for this branch/PR.

## Safety constraints

- No file content is downloaded or copied by this scaffold.
- No Dropbox token, app secret, account identifier, or production dataset is committed.
- The Vercel route returns 503 for POST until a real durable queue adapter and DROPBOX_APP_SECRET are configured.
- The cursor worker requires a durable manifest store and per-account lock adapter; no in-memory fallback is provided.
- No automatic destination writes, deletes, moves, canonical promotions, or cross-project merges.
- No deployment or webhook activation is performed by this commit.

## Remaining implementation gates

1. Select/provision a durable queue and manifest store compatible with the ratified hosting environment. Neon remains excluded.
2. Confirm Dropbox app ownership, app key/secret handling, least-privilege scopes, and account/namespace coverage.
3. Implement concrete durable queue, cursor store, manifest store, and distributed account-lock adapters; connect token refresh securely.
4. Run tests in a controlled sandbox with a test Dropbox app and a real durable backend.
5. Validate webhook challenge, signature, pagination, retries, cursor reset, revocation, and independent readback.
6. Obtain required CTO/security ratification and CEO approval before activating a live webhook or production deployment.
7. Obtain CI execution evidence and independent code/security review before merge.

## Test command

```sh
npm test
```

Tests use Node's built-in test runner and do not require external credentials or network access.
