# Documentation map

This directory is the documentation home for AIO Hub. Documents must state their status, owner role, version, source of authority, and evidence of verification where applicable.

## Estado honesto

Fail-closed service code, contracts and test suites exist and pass locally (`npm run verify`). ADR-002 (AUD9-01) was ratified by the CEO on 2026-12-13, but the mechanism is not implemented yet and there is still no production entrypoint. `LICENSE` is MIT (since 2026-12-13) — see [backlog.md](operations/backlog.md).

## Operação / status

Living operational documents (start here for day-to-day work):

- [backlog.md](operations/backlog.md) — classified pending items; historical evidence stays in place and is referenced, not moved.
- [verification.md](operations/verification.md) — canonical local verification (`npm run verify`) and what it does not cover.
- [env-baseline.md](operations/env-baseline.md) — product environment variables (single source with `.env.example`).
- [aiox-runtime.md](operations/aiox-runtime.md) — vendored AIOX snapshot policy (what may/may not be hand-edited).

Daily routine (single `repo-maintainer` agent): `aio-setup-playbook/aiox/aio-hub-maintenance-routine.md`.

## Arquitetura

- `architecture/` — architecture designs and boundaries ([índice](architecture/README.md)).
- `decisions/` — ADRs and decision status ([índice](decisions/README.md)); evidence packs and worksheets there are inputs, not ADRs.
- `implementation/` — implementation plans/phases and dated evidence ([índice](implementation/README.md)).

Other areas: `agents/` ([índice](agents/README.md)), `inventory/` ([índice](inventory/README.md)), `audit/` (findings, gaps, evidence references, remediation tracking), `reviews/` ([índice](reviews/README.md)).

## Segurança

Vulnerability reporting policy is the repo-root [`SECURITY.md`](../SECURITY.md). Security designs and inventories live in `security/` ([índice](security/README.md)).

## Reports

Declared exception: dated historical evidence lives in `audit/`, `reviews/` and `implementation/` (legacy homes — do not move or rewrite; `implementation/` is declared here as a legacy evidence home, not a living-docs area). New dated reports go **only** to `reports/` as `YYYY-MM-DD-<slug>.md`, immutable after publication — see [`reports/README.md`](reports/README.md). Dated files that happen to sit in `operations/` (`LOCAL-POSTGRESQL18-CI-VERIFICATION-001.md`, `VERCEL-PRIVATE-STAGING-001.md`) are frozen dated evidence despite their location — do not edit them as living docs.

## Fora de docs/

Root `README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`; `repository-blueprints/` (prepared, not provisioned): [Global AIO Digital Office Repository Blueprint](../repository-blueprints/aio-digital-office/README.md) and [Module Repository Template](../repository-blueprints/module-repository-template/README.md); vendored `.aiox-core/` snapshot (see `aiox-runtime.md`).

Governance note (2026-12-13): detailed internal governance records (GI-GOV-001, governance pack, ownership matrices, Supabase direction addendum) were moved to the private AIO vault (PRs #38/#39); this public tree keeps only the notice in [`governance/README.md`](governance/README.md).

## Convenção

`operations/` = fonte viva (editável, caminho fixo sem data); `reports/` = evidência datada (imutável — não reescrever, apenas acrescentar).

## Status vocabulary

Use explicit labels: `PROPOSED`, `DRAFT`, `UNDER_REVIEW`, `APPROVED`, `IMPLEMENTED`, `TESTED`, `VERIFIED`, `BLOCKED`, `SUPERSEDED`. Do not collapse these states. Approval of a document does not imply implementation authorization.

## Source-of-truth rule

The repository preserves versioned project artifacts. Existing approved governance records remain authoritative until their owners explicitly ratify a replacement. Do not silently rewrite or infer approval from a draft.
