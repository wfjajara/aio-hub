# Verification — aio-hub

Baseline local canônica (Windows/Node ≥22; ver `.nvmrc`):

```powershell
# testes completos (p0 + runtime + orchestrator)
npm test

# gate canônico: sanidade estrutural + testes
npm run verify
```

Equivalente manual às suítes (`package.json`):

```powershell
npm run test:p0
npm run test:runtime
npm run test:orchestrator
```

## O que NÃO é coberto pelo gate local

- **Integração PostgreSQL 18 real** (`tests/p0/postgres18.integration.test.mjs`,
  `tests/p0/sec-rev-001-generation.integration.test.mjs`): pula (skip) sem `P0_DATABASE_URL`.
  Para exercitar: `copy .env.example .env`, ajustar senha local, `docker compose up -d`,
  exportar `P0_DATABASE_URL` e garantir `pg` disponível (ver `LOCAL-POSTGRESQL18-DEVELOPMENT.md`).
  Verde sem URL **não** significa integração exercitada.
- **`scripts/verify-network-isolation.mjs`**: NÃO faz parte do gate local — ele exige processo
  sem interface não-loopback e roda apenas no container isolado do workflow
  `orchestrator-acceptance.yml` (`--network none`).
- **Coverage/lint/typecheck**: inexistentes hoje (ver `backlog.md` — MÉDIA).
- **CI no GitHub**: workflows passaram a disparar em `main` nesta rodada; se o GitHub Actions
  estiver bloqueado por billing/plano, vale a verificação local + revisão manual explícita
  (`CONTRIBUTING.md`) — registrar a evidência (comando, resultado, commit) no relatório da rodada.

## Evidência mínima de cada execução

Commit testado, comando, ambiente (SO/Node), data/hora, resultado (pass/fail/skip) e limitações.
Resultados de runs antigos em branches históricas aplicam-se somente àqueles commits/ambientes
(ver `README.md` raiz — "Project status").
