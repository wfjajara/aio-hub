# PR #4 — Exact-Commit Orchestrator & Network-Isolation Validation

- Date: 2026-11-04
- Result: **PASS — exact source commit validated**
- Repository: `wfjajara/aio-hub`
- Source commit under test: `80049c1cd316a4fcec57907760bfc9a6a2a49bcc`
- Workflow run: [41757592996](https://github.com/wfjajara/aio-hub/actions/runs/41757592996)
- Workflow job: `126337270308`
- Workflow trigger commit: `84ee50ed36d1e7f5da3b7dff884c241fce00a89a`
- Temporary validation branch: `aio-validation/orchestrator-exact-80049c1`
- Workflow file blob: `60b87a75738918756adfcd1be0115b6f8c4094de`
- Runtime image: `node:22-bookworm-slim`
- Runtime image digest: `sha256:4b150b48b4116e2a22f2c39cc27025fbf4f153e2078fd3b14d159fdb5c7279da`

## Exact source verification

The workflow trigger commit is not the source commit under test. The job explicitly checked out the requested source SHA and compared `git rev-parse HEAD` with the requested value before executing tests.

Read-back from the complete job log confirms:
- Workflow trigger commit: `84ee50ed36d1e7f5da3b7dff884c241fce00a89a`
- Requested source commit: `80049c1cd316a4fcec57907760bfc9a6a2a49bcc`
- Checked-out source commit: `80049c1cd316a4fcec57907760bfc9a6a2a49bcc`
- Exact source SHA equality: PASS

## Runtime isolation evidence

The test process ran in Docker with:
- `--network none`
- `--read-only`
- `--cap-drop ALL`
- `--security-opt no-new-privileges`
- `--pids-limit 128`
- `--memory 512m`
- `--cpus 1`
- `/tmp` as noexec/nosuid tmpfs
- source workspace mounted read-only
- UID:GID `1000:1000`

Full job logs confirm:
- No non-loopback network interface visible: PASS.
- Outbound HTTPS probe blocked with `EAI_AGAIN`: PASS.
- Docker image digest matches the digest recorded above.

## Orchestrator acceptance results

Command executed inside the isolated container: `npm run test:orchestrator`.

TAP results from the full job log:
- Total: 12
- Passed: 12
- Failed: 0
- Skipped: 0
- Cancelled: 0

All individual tests ORCH-T01 through ORCH-T12 passed.

## Interpretation and limits

This run closes the previously missing **exact-source-commit execution evidence** for the Central Orchestrator acceptance suite and network-isolation probe at commit `80049c1...`.

It does **not** establish:
- independent OPS or Security/Risk attestation;
- destination-native fencing or live provider conformance;
- AWS/DynamoDB provisioning, credentials or external access;
- production readiness, deployment approval or merge approval.

AUD9-01 remains OPEN/P0. AUD9-02 remains OPEN/P0. No production deployment, external destination mutation, merge, or main-branch write was performed.

## Evidence provenance

The validation workflow was placed on a temporary branch rooted at the target commit because the connected GitHub toolset does not expose the Actions `workflow_dispatch` operation. A push-triggered workflow on that isolated branch checked out and tested the exact target SHA. The trigger commit and tested source commit are deliberately recorded separately to avoid conflating them.

The full logs are available from the linked workflow run. Job conclusion: SUCCESS.
