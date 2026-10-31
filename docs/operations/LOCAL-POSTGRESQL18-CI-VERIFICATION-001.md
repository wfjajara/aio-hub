# PostgreSQL 18 Development Environment — CI Verification Evidence 001

**Date:** 2026-10-31
**Target commit tested:** `1e8e7bad84434559ed48b8c2e98abf2d2f32d3d4`
**Branch:** `feat/aio-hub-durable-vertical-slice-001`
**Execution environment:** Ephemeral GitHub Actions runner and PostgreSQL 18 service container.
**Local workstation status:** NOT VERIFIED — this CI run does not start Docker on the CEO's device.

## Evidence

### PostgreSQL 18 Integration

- Workflow run: [41237058508](https://github.com/wfjajara/aio-hub/actions/runs/41237058508)
- Job: `postgres18-integration`
- Conclusion: SUCCESS
- PostgreSQL image: `postgres:18`
- Container healthcheck: healthy; runner log states "postgres service is healthy."
- Server log: PostgreSQL `18.6` started and reported "database system is ready to accept connections."
- Migration assertion: `migration creates required tables and partial unique index` — PASS.
- Integration test summary: 160 tests, 160 passed, 0 failed, 0 skipped.
- The integration suite includes the PostgreSQL migration, atomic reservation, idempotency, concurrency and the repository's worker/recovery integration scenarios.
- The workflow stopped and removed the ephemeral service container at job completion.

### P0 Contract Tests

- Workflow run: [41237058510](https://github.com/wfjajara/aio-hub/actions/runs/41237058510)
- Job: `p0-contract-tests`
- Conclusion: SUCCESS
- Summary: 145 tests, 144 passed, 0 failed, 1 skipped.

### Runtime Tests

- Workflow run: [41237058503](https://github.com/wfjajara/aio-hub/actions/runs/41237058503)
- Job: `runtime-tests`
- Conclusion: SUCCESS
- Summary: 8 tests, 8 passed, 0 failed, 0 skipped.

## Scope and limitations

**Verified:** The exact target commit passed the GitHub-hosted PostgreSQL 18 integration workflow. The ephemeral PostgreSQL 18 service became healthy, the migration assertion passed, and all 160 tests in that workflow passed. The P0 and Runtime workflows also passed with the summaries above.

**Not verified:** Docker/Compose startup on the CEO's own computer; local `.env` configuration; local credentials; local workstation connectivity; persistence across a local restart; local execution of the integration suite.

**Not covered by this evidence:** production readiness, a hosted persistent database, external provider connectivity, destination-native fencing, authenticated external destination readback, crash/restore across independent infrastructure, or closure of AUD9-01/AUD9-02.

## Safety

No paid database provider or subscription was used. No Neon connection was created. No production database, secret, migration, or deployment was created. The CI database was ephemeral and was removed after the job.
