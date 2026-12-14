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

## Baseline 2026-12-13 (organizacao repo-a-repo)

- Dependabot ativo: npm + github-actions semanais (limite de 3 PRs cada); diretorios vendor `.aiox-core/` fora de escopo (snapshot congelado 5.4.1; ver o cabecalho do `.github/dependabot.yml`).
- `pg`: o backlog de 2026-12-12 registrou `pg@8.16.3` "pinada"; hoje o `package.json` declara `pg ^8.23.1` (range), apos o bump `1224571` (chore deps-dev, via dependabot). O registro antigo fica como historico datado — nao tratar `pg` como pin exato.
- Verify endurecido: `.gitattributes` criado e incluido no required junto de `.gitignore`, `.github/CODEOWNERS`, `.github/dependabot.yml`, os 5 workflows e `db/migrations`; o discovery das suites roda com try/catch (falha de leitura vira item de VERIFY FAIL, nao crash sem diagnostico).
- Runtime recount: `.aiox-core/` = 1.191 de 1.651 arquivos versionados (`git ls-files`, 2026-12-13, ciclo de manutenção completa) — corrige o 1.654 registrado na rodada anterior e o 1.668 ainda citado no relatório datado de auditoria de 2026-12-12 (histórico, não reescrever).
- Ciclo 2026-12-13 (manutenção completa): `verify.mjs` endurecido (raiz-relativo, fail-closed, ADR interno/índice, links mortos, TODO de produto, frases de visibilidade) e agora roda também em CI via `.github/workflows/verify.yml`; workflow SEC-REV-001 retargetizado para `main`+PR (antes só disparava no branch já deletado `fix/sec-rev-001-immediate-revocation`); cobertura/typecheck/lint seguem sem gate — baseline medida com `node --experimental-test-coverage` (adapter PG 36,79% linhas local via fake pool; `destination-contract.mjs` 87,23%), registrada no relatório do ciclo.
