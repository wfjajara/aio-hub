# AIO Digital Office — Dropbox Offsite Backup Sink v0.1

**Status:** ADAPTER IMPLEMENTED; AUTOMATED CONTRACT TESTS PENDING CI; LIVE DROPBOX UPLOAD NOT PERFORMED.  
**Branch:** `feat/dropbox-sync-engine-readonly-v0.1`  
**PR:** https://github.com/wfjajara/aio-hub/pull/7  
**Policy:** Dropbox destination path and OAuth token must be explicitly configured by an authorized operator. No D1 provisioning, no production activation, no paid services, no Neon.

## Implemented

- `src/adapters/dropbox-offsite-backup-sink.js` implements a Dropbox API content adapter using injected `fetch` and an explicit short-lived/managed access token supplied by the runtime.
- Requires an explicit absolute Dropbox folder path; rejects root-only and traversal paths.
- Writes deterministic account/session/table/page objects under the configured root.
- Uses Dropbox upload mode `add`, `autorename=false`, and strict conflict behavior; never requests overwrite or rename.
- Calculates a SHA-256 digest over the exact serialized page bytes.
- Always downloads the canonical path after upload. A conflict/retry is accepted only if the remote bytes match exactly; a differing object at the same immutable path is rejected.
- `deliverAndAcknowledge` advances the D1 export checkpoint only after upload and exact remote readback verification.
- `readPage` reads a backup object and verifies the embedded AIO page checksum before returning it.
- Default maximum page payload is 8 MiB; this is a conservative application limit, not a Dropbox API maximum.

## Automated contract tests

- `test/dropbox-offsite-backup-sink.test.js` covers immutable upload, exact readback, idempotent retry, conflicting content rejection, tampered readback, acknowledgement ordering, fail-closed behavior and path/token validation.
- Tests use a mocked Dropbox API; they do not prove actual Dropbox account permissions, OAuth refresh, API behavior, retention policy or offsite durability.

## Required live gates

1. CEO/operator supplies an authorized Dropbox destination path and connects an appropriately scoped token in the runtime secret store.
2. Upload a test page to that destination and read it back through Dropbox.
3. Verify that an existing immutable object is never replaced; identical retry is accepted only after byte-for-byte readback.
4. Connect to an authorized D1 export session and prove checkpoint advancement occurs only after remote readback.
5. Run a restore drill into a separate empty test D1 database, then obtain independent security review and explicit CEO approval before any merge or activation.

No Dropbox upload, D1 provisioning, migration, Queue/Worker provisioning, deployment, paid resource or Neon connection is performed by this code-only task.
