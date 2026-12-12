# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/). Este repositório não
publica releases versionadas; entradas abaixo registram marcos de estrutura/governança.
Histórico completo e evidências datadas permanecem em `docs/audit/` e `docs/implementation/`.

## [Unreleased]

### Added

- Estrutura operacional P0/P1 (2026-12-12): `docs/operations/backlog.md`, `verification.md`,
  `env-baseline.md`, `aiox-runtime.md`; README mínimo nas áreas de docs sem índice;
  `.editorconfig`, `.nvmrc`, `scripts/verify.mjs` (`npm run verify`).
- CI: gatilhos em `main` + `workflow_dispatch` + `dependabot.yml` versionado.

### Fixed

- `.env.example` separado em variáveis do produto × template AIOX/tooling; `tests/README.md`
  corrigido; `core-config.yaml` reconciliado para Windows (Docker MCP/CodeRabbit-WSL off).

### Notes

- Nenhuma mudança de lógica de produto nesta rodada (somente estrutura, docs, CI e config).
