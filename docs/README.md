# Documentation map

This directory is the documentation home for AIO Hub. Documents must state their status, owner role, version, source of authority, and evidence of verification where applicable.

## Areas

- `architecture/` — architecture designs and boundaries ([índice](architecture/README.md)).
- `governance/` — governance model, authority matrix, repository boundaries ([índice](governance/README.md)).
- `decisions/` — ADRs and decision status.
- `operations/` — operational protocols, runbooks, and verification procedures.
- `implementation/` — implementation plans/phases and dated evidence ([índice](implementation/README.md)).
- `audit/` — findings, gaps, evidence references, and remediation tracking.
- `reviews/` — independent review packets, versioned ([índice](reviews/README.md)).
- `security/` — security designs and inventories ([índice](security/README.md)); reporting policy is the repo-root `SECURITY.md`.
- `agents/` — agent specifications and validation records ([índice](agents/README.md)).
- `inventory/` — point-in-time technical inventories ([índice](inventory/README.md)).

Living operational documents (start here for day-to-day work):

- [backlog.md](operations/backlog.md) — classified pending items; historical evidence stays in place and is referenced, not moved.
- [verification.md](operations/verification.md) — canonical local verification (`npm run verify`) and what it does not cover.
- [env-baseline.md](operations/env-baseline.md) — product environment variables (single source with `.env.example`).
- [aiox-runtime.md](operations/aiox-runtime.md) — vendored AIOX snapshot policy (what may/may not be hand-edited).

## Status vocabulary

Use explicit labels: `PROPOSED`, `DRAFT`, `UNDER_REVIEW`, `APPROVED`, `IMPLEMENTED`, `TESTED`, `VERIFIED`, `BLOCKED`, `SUPERSEDED`. Do not collapse these states. Approval of a document does not imply implementation authorization.

## Source-of-truth rule

The repository preserves versioned project artifacts. Existing approved governance records remain authoritative until their owners explicitly ratify a replacement. Do not silently rewrite or infer approval from a draft.

## Governance references

- [GI-GOV-001 — Modelo de Governança, Responsabilidades e Alçadas v1.0](governance/GI-GOV-001-MODELO-GOVERNANCA-RESPONSABILIDADES-ALCADAS-v1.0.md) — documentalmente APROVADO; implementação NÃO IMPLEMENTADA / NÃO HOMOLOGADA.
- [GI-GOV-PACK-001 — Pacote Integrado de Governança e Controle v1.0](governance/GESTAO-INTELIGENTE-GOVERNANCE-PACK-v1.0.md) — aprovado para formalização; estado técnico NÃO IMPLEMENTADO / NÃO HOMOLOGADO.
- [AIO-DO-GOV-INTEGRATION-001 — Integração da Matriz de Autoridade](governance/AIO-DO-GOV-INTEGRATION-001-INTEGRACAO-MATRIZ-AUTORIDADE-v1.0.md) — integração documental; estado técnico NÃO IMPLEMENTADO / NÃO HOMOLOGADO.

- [GitHub Repository Inventory & Ownership Matrix v1.0](governance/GITHUB-REPOSITORY-INVENTORY-AND-OWNERSHIP-MATRIX-v1.0.md) — accessible inventory and boundaries; deeper audits of AIO Money and AIO Prop remain partial.
- [Repository Ownership Boundaries v1.0](governance/REPOSITORY-OWNERSHIP-BOUNDARIES-v1.0.md) — boundaries between global governance, Hub and modules.
- [Global AIO Digital Office Repository Blueprint](../repository-blueprints/aio-digital-office/README.md) — prepared, not provisioned.
- [Module Repository Template](../repository-blueprints/module-repository-template/README.md) — prepared, not provisioned.

- [Supabase Infrastructure Direction Addendum v1.0](governance/SUPABASE-INFRASTRUCTURE-DIRECTION-ADDENDUM-v1.0.md) — CEO direction: Supabase authorized platform choice; Neon excluded from current scope; project mapping and technical implementation remain pending.
