# AIO Hub

AIO Hub is the command center within the AIO Digital Office. It is a dedicated, public repository for the Hub's architecture, technical decisions, and implementation work (visibility verified via GitHub API on 2026-12-13; detailed internal governance records live in the private AIO vault — see `docs/governance/README.md`).

## Project status

- Repository: dedicated public repository (GitHub API-verified 2026-12-13: `visibility=PUBLIC`; `"private": true` in `package.json` only blocks npm publication and does not change GitHub visibility); this branch contains application/runtime source, migrations, workflows and acceptance-test infrastructure.
- Canonical project: AIO Hub, within AIO Digital Office.
- Current workstream: AUD9-01 — reservation and fencing for coordinated execution.
- Runtime/test infrastructure: present on `main`; successful tests apply only to their recorded commits and environments.
- Production runtime, production deployment, live integrations and production operation: NOT ESTABLISHED by this branch-level evidence.

## Authority and boundaries

- The CEO retains approval authority for strategy, budget, legal/risk, external publication, permissions, and other reserved decisions.
- The Central Orchestrator remains the sole orchestration authority.
- Jarvis is an assistant interface; it does not replace the Orchestrator or approve critical actions.
- No production credentials, secrets, personal data, or live operational datasets belong in this repository.
- A document or repository commit is not authorization to deploy, incur spend, connect services, migrate data, or execute live operations.

## Repository map

- `api/` + `public/` — serverless handlers and the static page (platform edge; fail-closed until DB/auth are approved — see backlog).
- `src/` — domain code (`p0/` contracts/adapters, `orchestrator/`).
- `db/migrations/` — versioned SQL migrations.
- `config/` — example configuration only (`orchestrator.example.json` is **not loaded** by any code today; wiring awaits the composition root — see backlog).
- `scripts/` — local verification helpers (`verify.mjs` is the canonical local gate).
- `.github/workflows/` — CI per suite (P0, runtime, orchestrator, PostgreSQL 18 integration, SEC-REV-001 generation, repository verification gate).
- `docs/` — architecture, governance, contracts, and decision records. Full index: [`docs/README.md`](docs/README.md).
- `docs/decisions/` — Architecture Decision Records (ADRs), including explicit status and approval state.
- `docs/operations/` — operational protocols, runbooks, verification, and the living backlog.
- `docs/audit/` — audit findings and evidence references.
- `schemas/` — reserved for future ratified schemas (currently policy-only: `schemas/README.md`); today contracts live in `src/p0/*contract*.mjs` + `db/migrations/`. Only ratified schemas may be treated as normative.
- `tests/` — fixtures and tests (`p0/`, `runtime/`, `orchestrator/`); test results must identify the environment and evidence.
- `.aiox-core/` — vendored AIOX framework snapshot (generated; see `docs/operations/aiox-runtime.md`). Not product code.

## Quickstart (local development)

Requirements: Node.js ≥ 22 (`.nvmrc` = 22) and, for the local database, Docker.

```powershell
Copy-Item .env.example .env        # then set a local-only POSTGRES_PASSWORD in .env
docker compose up -d               # PostgreSQL 18 on 127.0.0.1:${POSTGRES_PORT:-5432}
npm test                           # p0 + runtime + orchestrator suites
```

Environment variables are defined once in [`docs/operations/env-baseline.md`](docs/operations/env-baseline.md)
(mirrored by `.env.example`). There is no production entrypoint/start script by design:
handlers in `api/` fail closed until the database/authenticator implementation is authorized and wired (AUD9; ADR-002 ratified 2026-12-13, implementation pending — see backlog).

## Verification

Canonical local gate (structure sanity + full test suites): `npm run verify`.
What it does **not** cover (real PostgreSQL integration without `P0_DATABASE_URL`, coverage/lint
gaps, CI billing limits) is stated explicitly in [`docs/operations/verification.md`](docs/operations/verification.md).
Contribution rules: [`CONTRIBUTING.md`](CONTRIBUTING.md) · Vulnerability reporting: [`SECURITY.md`](SECURITY.md) ·
Pending items: [`docs/operations/backlog.md`](docs/operations/backlog.md).

## Working rules

1. Preserve history; prefer additive, reviewable changes.
2. Distinguish proposed, drafted, approved, implemented, tested, and verified states.
3. Every technical decision must record its owner, rationale, alternatives, consequences, and approval state.
4. Fail closed when ownership, fencing, destination behavior, or execution outcome is uncertain.
5. Never claim a test, integration, deployment, or synchronization without recorded evidence.

## Initial scope (historical baseline)

The original repository-initialization commit established repository identity and documentation structure only. That statement describes the initial commit, not the current `main` tree. Subsequent commits added application/runtime source, migrations, CI workflows and acceptance-test infrastructure. Their presence does not establish production deployment, production credentials, live integrations, or successful production operation.
