# architecture/

Designs e fronteiras de arquitetura do AIO Hub (coordenação/dispatch, seleção de banco, etc.).

- Proposta técnica ≠ decisão ratificada: decisões vivem em [`../decisions/`](../decisions/).
- Índice geral: [`../README.md`](../README.md).

## Mapa runtime x produto (2026-12-13)

| Area | Onde | Natureza |
|---|---|---|
| Runtime AIOX vendorizado | `.aiox-core/` (snapshot 5.4.1; 1.191 de 1.651 arquivos versionados) + espelhos `.agents/`, `.claude/`, `.codex/`, `.cursor/`, `.antigravity/`, `.gemini/`, `.kimi/` | L1/L2: nao editar a mao; upgrade = reinstalar/regenerar da fonte do framework. Detalhe em [`../operations/aiox-runtime.md`](../operations/aiox-runtime.md). |
| Produto | `api/` (health/index/recovery-operations), `src/orchestrator/` + `src/p0/`, `db/migrations/`, `schemas/`, `config/`, `public/` | Codigo do AIO Hub; o produto nao importa nada de `.aiox-core`. Dentro de `src/p0/`, `reference-model.mjs`, `protected-destination-sandbox.mjs` e `dynamodb-fencing-conformance-simulator.mjs` sao modelos/simuladores de teste (sem consumidor de runtime); o adapter PostgreSQL e o codigo candidato a runtime. `config/orchestrator.example.json` e apenas exemplo — nao carregado por codigo algum. |
| Testes | `tests/p0/`, `tests/runtime/`, `tests/orchestrator/` | Suites do gate local (`scripts/verify.mjs`); integracao PG18 pula sem `P0_DATABASE_URL`. |
| Operacao | `scripts/verify.mjs`, `.github/workflows/` (5), `.github/dependabot.yml`, `docs/operations/` | Gate canonico local + CI; estado vivo em `docs/operations/`. |
