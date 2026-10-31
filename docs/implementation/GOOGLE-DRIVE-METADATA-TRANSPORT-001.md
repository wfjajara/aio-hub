# Google Drive Metadata Transport — AIO Hub Bridge

**Status:** IMPLEMENTED WITH MOCKED CLIENT; live Google OAuth pending.

This bridge connects the provider-neutral Google Workspace adapter to the Google Drive read-only API client.

## Mapping
- Adapter `read` → Drive `files.list` metadata query.
- Adapter `readback` → Drive `files.get` and metadata fingerprint comparison.
- Adapter `verifyEvidence` → validate evidence envelope, then perform a fresh authoritative metadata readback.
- Adapter `mutate` → always rejected by the read-only client.

Evidence contains the Drive authority identifier, file ID, evidence reference, canonical metadata snapshot and SHA-256 fingerprint. Verification re-reads the metadata and compares the fingerprint. The fingerprint is an integrity comparison, not a Google signature.

## Test boundary
Tests use a deterministic fake client and prove method mapping, mutation rejection, evidence-envelope validation and readback mismatch handling. They do not authenticate with Google or access a real Drive.
