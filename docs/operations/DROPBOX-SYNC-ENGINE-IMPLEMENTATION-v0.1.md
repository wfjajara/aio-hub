# AIO Digital Office — Dropbox Sync Engine v0.1

**Status:** IMPLEMENTED AS AN ISOLATED CODE SCAFFOLD; NOT CONNECTED; NOT DEPLOYED.  
**Branch:** feat/dropbox-sync-engine-readonly-v0.1  
**Mode:** read-only-first; no Neon; no production credentials.

## Implemented

- Dropbox webhook GET challenge response.
- HMAC-SHA256 signature validation using constant-time digest comparison.
- Notification payload validation and account-ID deduplication.
- Durable-queue adapter contract that intentionally fails closed until configured.
- Cursor worker contract with recursive bootstrap, pagination, account lock, atomic page/cursor persistence contract, and cursor-reset reconciliation.
- Unit tests for webhook validation, malformed payloads, queue failure, pagination, and reset recovery.
- Versioned JSON schema.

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
3. Implement concrete Dropbox API client, durable cursor store, manifest store, and account-lock adapter.
4. Run tests in a controlled sandbox with a test Dropbox app.
5. Validate webhook challenge, signature, pagination, retries, cursor reset, revocation, and readback.
6. Obtain required CTO/security ratification and CEO approval before activating a live webhook or production deployment.

## Test command

```sh
npm test
```

Tests use Node's built-in test runner and do not require external credentials or network access.
