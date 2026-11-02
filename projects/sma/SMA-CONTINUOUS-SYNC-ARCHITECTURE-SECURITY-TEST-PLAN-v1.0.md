# SMA — Continuous Synchronization Architecture & Security Design v1.0

**Status:** DESIGN BASELINE — NOT DEPLOYED  
**Sync ID:** SMA-GLOBAL-SYNC-2026-11-02-001  
**Repository:** wfjajara/aio-hub  
**Base branch:** sma/global-sync-v1.0  
**Work branch:** sma/continuous-sync-design-v1.0  
**Base commit:** 42529adf4f7d80beabd7c17acb275f002cd74778  
**Scope:** Dropbox, Notion, GitHub, Vercel  
**Production policy:** NO PRODUCTION WRITES, NO MAIN MERGE, NO ALIAS CHANGES

## 1. Objective and non-goals

Design a continuous, auditable synchronization service across the four connected platforms. The first implementation must run only in an isolated GitHub branch and Vercel staging. It must preserve originals, prevent silent overwrites, support exact readback, and quarantine ambiguous conflicts.

This document is a design artifact. It does not assert that credentials, webhooks, scheduled jobs, or automatic synchronization are configured.

Non-goals for this phase:
- No merge to main.
- No production deployment, promotion, alias reassignment, or domain mutation.
- No automatic deletion or destructive reconciliation.
- No assumption that every platform copy is equally authoritative.
- No storage or disclosure of raw credentials in repository files, logs, commits, or issue comments.

## 2. Authority model: artifact-level source of truth

A global bidirectional sync must not use a single blanket "last write wins" rule. Each artifact receives an explicit authority record:

- `artifact_id`: stable logical identity.
- `artifact_type`: code, package, structured data, Paper document, Notion page, deployment metadata.
- `canonical_platform`: exactly one authoritative platform per artifact.
- `canonical_locator`: platform-native ID/path.
- `replica_targets`: permitted destinations.
- `write_policy`: mirror-only, proposal-only, or approved-write.
- `version_token`: commit SHA, revision, ETag, cursor, or equivalent.
- `content_hash`: SHA-256 of normalized export where supported.
- `last_verified_at`: timestamp of successful readback.
- `conflict_state`: clear, pending, quarantined, or resolved.

Until an artifact is registered, incoming events are observation-only and cannot mutate another platform.

Initial safe defaults:
- GitHub: canonical for machine-readable release manifests, automation source, tests, and versioned code.
- Dropbox Paper: canonical only for explicitly designated Paper-native operating records; all sync writes append new sections or new versioned documents.
- Notion: canonical only for explicitly designated Notion-native pages/databases; sync creates versioned snapshots or proposed updates, never silently replaces page bodies.
- Vercel: deployment output and runtime state are derived evidence, not a content-authority source. Staging only.

The authority registry itself is version-controlled in this repository and changes require explicit review.

## 3. Proposed event-driven architecture

1. **Event intake:** receive provider webhook notifications where supported; use a bounded polling/reconciliation fallback where webhooks or event coverage are unavailable.
2. **Authentication:** validate provider signature, timestamp/replay window, and event origin before accepting an event.
3. **Durable inbox:** persist event ID, provider, object locator, event type, received time, and payload digest. Do not persist access tokens or unnecessary personal data.
4. **Deduplication:** enforce a unique key on provider + event ID; retries must be idempotent.
5. **Fetch current state:** retrieve the latest object from the provider API. Treat webhook payloads as notifications, not authoritative content.
6. **Normalize:** convert only supported artifact types to canonical UTF-8 representations; preserve raw originals and metadata.
7. **Authority and conflict check:** compare authority record, version token, and hash. If two changed copies compete or ownership is unknown, quarantine and request human resolution.
8. **Plan:** produce a dry-run diff and an explicit list of proposed writes.
9. **Apply:** execute only writes allowed by the artifact's policy. First pilot permits GitHub branch writes and Vercel staging deployment only; Dropbox/Notion writes remain append-only or proposal-only until separately tested.
10. **Readback:** re-fetch each written object, compare exact bytes where available or normalized content plus SHA-256, and record the result.
11. **Evidence ledger:** append event ID, source version, destination version, operation, hash, test outcome, and correlation ID. Never include secrets.
12. **Reconciliation:** periodic/manual bounded scan detects missed webhooks, drift, and incomplete transactions. Reconciliation is read-only until a write plan is approved.

## 4. Authentication and secret handling

### Provider authentication
- **GitHub:** dedicated GitHub App installation or narrowly scoped fine-grained token. Prefer GitHub App short-lived installation tokens. Limit repository access to `wfjajara/aio-hub` and required contents/actions permissions only.
- **Dropbox:** OAuth 2.0 refresh token held in the CI secret store; request only the scopes required for the specific Paper/files endpoints. Separate read-only and write-capable credentials if the API permits.
- **Notion:** dedicated internal integration token with access only to the SMA register/pages and required capabilities. Share only the minimum pages with the integration.
- **Vercel:** project-scoped deployment token where supported; no team-wide token unless unavoidable and explicitly justified. Deploy to staging only.

### Storage and runtime rules
- Store secrets only in GitHub Actions encrypted secrets or environment-scoped secrets; use a protected `sma-staging` environment and required reviewers before any write-capable job.
- Prefer OIDC short-lived credentials where the provider supports it. Do not assume Dropbox or Notion supports GitHub OIDC federation.
- Never put secrets in source code, JSON manifests, artifacts, logs, deployment URLs, commit messages, or test fixtures.
- Mask secret values; prevent shell tracing; disable verbose HTTP request logging; redact authorization headers and token-bearing query strings.
- Rotate credentials on suspected exposure; revoke obsolete tokens; record credential owner, scope, expiry/rotation date, and last validation without recording the value.
- Separate read-only discovery from write-capable execution. A job must fail closed if a required secret is missing, invalid, over-scoped, or cannot be validated.
- Webhook secrets are distinct per provider and used only for HMAC/signature validation. Enforce replay protection and constant-time signature comparison.
- Do not read or print decrypted Vercel environment variable values during inventory. Record only names, target environments, and presence/absence where available.

### Required secret inventory (names only; values must be configured by an authorized operator)
- `GH_APP_ID`, `GH_APP_PRIVATE_KEY` or approved GitHub token mechanism.
- `DROPBOX_APP_KEY`, `DROPBOX_APP_SECRET`, `DROPBOX_REFRESH_TOKEN`.
- `NOTION_INTEGRATION_TOKEN`.
- `VERCEL_STAGING_TOKEN`.
- Provider-specific webhook signing secrets, if webhook delivery is enabled.

No secret value has been requested, retrieved, or stored by this design step.

## 5. Safety and consistency controls

- Idempotency key for every write; retry with exponential backoff and jitter only for transient failures.
- Per-artifact lease/lock to prevent concurrent writers.
- Optimistic concurrency using revision/ETag/commit checks immediately before writes.
- No last-write-wins for human-authored content.
- Two-phase operation: dry-run diff, then policy-authorized apply.
- Append-only evidence and versioned snapshots; never overwrite original source artifacts.
- Rate-limit handling, bounded retries, dead-letter/quarantine queue, and manual replay.
- Circuit breaker after repeated auth, integrity, or provider errors.
- Content-type allowlist, maximum size limits, malware-safe file handling, and path traversal protections.
- SHA-256 after normalization and after destination readback; report exact-byte parity only when exact bytes are actually available.
- Vercel target assertion must equal `staging`; reject any deployment operation whose target is production or ambiguous.
- Explicit denylist for main branch, production aliases/domains, and destructive APIs in the first pilot.

## 6. Test plan and acceptance criteria

All tests run against mocks, provider sandboxes, or isolated branch/staging resources. No production object is a test fixture.

| ID | Scenario | Expected result |
| --- | --- | --- |
| SYNC-T01 | Valid signed webhook | Event accepted and durably recorded |
| SYNC-T02 | Invalid signature | Rejected; no provider fetch or write |
| SYNC-T03 | Replay/duplicate event | Deduplicated; no duplicate write |
| SYNC-T04 | Missing/expired credential | Fail closed; no mutation |
| SYNC-T05 | Least-privilege permission denied | Classified as BLOCKED; no privilege escalation |
| SYNC-T06 | Same content/hash on both sides | No-op; evidence recorded |
| SYNC-T07 | Canonical source changed | Dry-run diff created; policy-authorized replica update only |
| SYNC-T08 | Non-canonical replica changed | Quarantine/proposal; no overwrite of canonical |
| SYNC-T09 | Both sides changed | Conflict quarantined; human resolution required |
| SYNC-T10 | Concurrent events for same artifact | Single writer via lease; idempotent result |
| SYNC-T11 | Provider timeout / 429 / 5xx | Bounded retry; no duplicate mutation |
| SYNC-T12 | Destination write succeeds but readback differs | FAIL; stop downstream propagation |
| SYNC-T13 | SHA-256 mismatch | FAIL; quarantine artifact and preserve both versions |
| SYNC-T14 | Vercel deployment target is production/unknown | Hard block |
| SYNC-T15 | Attempt to write main or production alias | Hard block; security event recorded |
| SYNC-T16 | Secret appears in logs/artifact | Test fails; redact and stop pipeline |
| SYNC-T17 | Reconciliation discovers missed event | Read-only drift report; no automatic repair absent policy |
| SYNC-T18 | Provider API scope exceeds approved set | BLOCKED; require credential reissue |

Acceptance gates:
- 100% pass for security-critical tests T01–T05, T08–T10, T12–T16.
- No test may report PASS without captured evidence and a verified assertion.
- All remaining tests must be PASS or explicitly BLOCKED with reason; NOT_RUN is not accepted as completion.
- Test logs must be redacted and linked to commit SHA, branch, run ID, and correlation ID.
- No production target or main-branch write is observed in the complete test run.

## 7. Phased implementation

**Phase A — Design and access inventory (current):** architecture, authority registry schema, threat model, credential names/scopes, test plan. No credentials read; no automation enabled.

**Phase B — Read-only connectors:** provider health checks and object metadata/readback using least-privilege credentials. No writes. Validate rate limits, cursors, webhook verification, and audit logging.

**Phase C — Isolated write pilot:** one explicitly selected low-risk test artifact; GitHub feature branch and Vercel staging only. Dropbox/Notion write tests use dedicated test pages/documents, not canonical operating records.

**Phase D — Controlled multi-platform pilot:** expand only after Phase C evidence and CEO approval of the artifact authority map and write matrix.

**Phase E — Continuous operation:** enable provider events and bounded reconciliation only after security review, failure recovery test, and explicit CEO approval. Production remains out of scope.

## 8. Current blockers / required evidence

- Provider API credential presence, scope, ownership, and expiry are not yet verified.
- Webhook endpoint and signature validation are not implemented.
- No durable event inbox, queue, lock, or reconciliation worker is implemented.
- Dropbox Paper and Notion write semantics need isolated test documents/pages.
- Artifact-level canonical authority map needs review and approval.
- No automated runtime tests have been executed by this design commit.

## 9. Execution record

- Branch created: `sma/continuous-sync-design-v1.0`.
- Base commit: `42529adf4f7d80beabd7c17acb275f002cd74778`.
- This document is a design baseline only.
- No credentials were accessed or modified.
- No Dropbox, Notion, Vercel, production, alias, or main-branch content was changed.
