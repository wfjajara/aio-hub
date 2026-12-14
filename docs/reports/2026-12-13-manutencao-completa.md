# Manutenção completa — aio-hub — 2026-12-13

Relatório datado (imutável após publicação). Ciclo executado sob o prompt
`aiox-prompt-manutencao-completa` (aio-setup-playbook), com alvo determinado por
**descoberta automática**: a sessão estava dentro do repositório git
`C:\Users\WFJA\orca\projects\aio-hub` (`git rev-parse --show-toplevel`), logo o
alvo foi **somente este repositório**. Nenhum outro repo foi tocado.

## 1. Inventário (pré-edição, com evidência)

| Item | Evidência |
|---|---|
| Branch/sync | `main` @ `d0a8dd4` (merge PR #41), `0/0` vs `origin/main`, working tree limpo |
| Arquivos versionados | 1.647 (`git ls-files`); 1.191 em `.aiox-core/` (72%, snapshot vendorizado 5.4.1) |
| GitHub | 0 PRs abertos, 0 issues abertas; `visibility=PUBLIC` (API); `security_and_analysis`: secret scanning + push protection + dependabot security updates **enabled** |
| Dependabot alerts | **32 abertos** (24 high, 8 medium) — todos em manifests vendorizados (`.aiox-core/package.json`, `.aiox-core/package-lock.json`, `.../health-dashboard/package-lock.json`) |
| Baseline local | `npm run verify` PASS — 164 pass / 2 skipped (integração PG18 sem `P0_DATABASE_URL`) / 0 fail |
| CI na `main` | runs de 2026-12-13 success (ex.: P0 `49066889735`, runtime `49066889626`, orchestrator `49066889624`); 1 run `Dependabot Updates` failure transitório em 2026-12-13T20:49Z (`49162066527`, event `dynamic`), success depois (`49165129216`) |
| `.env` | não rastreado (`git ls-files -- .env` vazio); `npm audit` raiz: 0 vulnerabilidades |
| TODO/FIXME em produto | zero em `src/ api/ tests/ scripts/` (23 ocorrências só em templates de skills espelhadas) |

## 2. Revisão multiagente (paralelo, somente leitura)

Três lentes via subagentes read-only, cada achado com `arquivo:linha`:

- **@architect**: propagação incompleta da renumeração ADR-001→ADR-002 (título
  interno e 5 refs mortas); 2 implementações incompatíveis de
  `validateDestinationContract` + 3 cópias divergentes de `canonicalJson`;
  `verify.mjs` não enforça a lista P2 que alega; adapter monolítico de 840
  linhas misturando runtime com simuladores; taxonomia de evidência datada com
  3+ casas; formato de backlog fora do padrão estate. Sem P0: postura
  fail-closed honesta.
- **@data-engineer + segurança**: sem P0, sem SQL injection (parametrizado),
  sem `.env`/credenciais rastreadas. P1 gated AUD9: identidade/aprovação
  CEO aceitas do chamador sem autenticação criptográfica
  (`src/orchestrator/index.mjs:84-121`), sem modelo de papéis/RLS nas
  migrations. P2: tags mutáveis em CI, gaps de `.gitignore`,
  `P0_DATABASE_URL` ativa no exemplo derrotando o skip, sem runner de
  migrations, health expunha `environment`, 401 para under-scoped.
- **@qa + @devops + produto**: **P0** — workflow SEC-REV-001 nunca disparou em
  `main` (trigger só no branch já deletado) e o `verify.mjs` **nunca rodou em
  CI** (guards locais, triggers com path-filter). P1 — README de “feature
  branch”, `schemas/` superestimado, guards do verify fail-open/narrow.
  P2 — CHANGELOG congelado em 2026-12-12, branch names mortos nos triggers,
  workflows sem `npm ci`, contagens drifts.

## 3. Plano consolidado e execução (safe-now aplicado)

Itens aplicados neste ciclo (menor mudança possível; nada de produto além de
duas correções pontuais com teste):

1. **SEC-REV-001**: trigger `push` de `fix/sec-rev-001-immediate-revocation`
   (deletado) → `main` + **novo** `pull_request` para `main` (paths já scoped).
2. **CI do verify**: novo `.github/workflows/verify.yml` (push/PR em `main`,
   permissions mínimas, timeout, `persist-credentials: false`, `npm ci`,
   `node scripts/verify.mjs`).
3. **ADR-002**: título interno e linha de status corrigidos; refs mortas
   corrigidas nas docs vivas (`ADR-001-candidate…`, `coordination-and-dispatch`,
   worksheet, evidence pack); índice `docs/decisions/README.md` com **Status**
   por ADR. A ref histórica em `docs/audit/AUD9-01-completion-evidence-matrix.md:34`
   **não** foi reescrita (evidência datada) — fica aqui anotada como superseded
   pela renumeração.
4. **Visibilidade**: repo é **PUBLIC** (API). `README.md:3,7` e `SECURITY.md:5`
   diziam “privado” — wording corrigido para a realidade (mudar a visibilidade
   em si é decisão reservada ao owner, registrada no backlog). Guarda no
   `verify.mjs` contra regressão dessas frases.
5. **`.gitignore`**: `+.pgpass .ssh/ .kube/ *.jwk *.p8 oauth*.json .vercel/`
   (verificado com `git check-ignore` antes: ausentes).
6. **`.env.example`**: `P0_DATABASE_URL` comentada por padrão (sem ela os
   testes PG **pulam** em vez de falhar/suceder contra placeholder);
   `env-baseline.md` reconciliado; `VERCEL_ENV` saiu do payload público.
7. **`api/health.mjs`**: removido `environment` do payload (fingerprinting);
   suíte runtime não assertava o campo — verde esperado.
8. **`api/recovery-operations.mjs`**: principal autenticado sem scope →
   **403** `RECOVERY_MONITOR_FORBIDDEN`; não autenticado → 401 (teste atualizado
   cobrindo os dois).
9. **`scripts/verify.mjs` endurecido (fail-closed)**: paths relativos à raiz via
   `import.meta.url`; git falho = FAIL (antes passava silencioso); `.env.example`
   no required com chaves ativas × comentadas; paths P2 (`docs/architecture`,
   `decisions`, `security`, `reports`, `schemas`, `verify.yml`); ADR: ID interno
   == arquivo, índice completo, refs `ADR-*.md` existentes; links relativos
   mortos em docs vivas; mojibake em `docs/` inteiro; TODO/FIXME zerado em
   `src/api/tests/scripts`; discovery de testes vazia = FAIL.
10. **Workflows**: branch morta `feat/aio-hub-durable-vertical-slice-001`
    removida dos triggers (4 arquivos); `npm ci` adicionado a
    `p0-contract-tests.yml` e `runtime-tests.yml`. Exceção registrada: o
    workflow do orchestrator roda em container `--read-only` com mount
    read-only — `npm ci` ali exigiria tmpfs de `node_modules`; hoje zero deps
    de runtime no orchestrator, então fica como está.
11. **Docs/contagens**: `README.md` (main, 6 workflows, `schemas/` policy-only,
    `config/` exemplo não carregado), `CONTRIBUTING.md` (sem prometer lint
    inexistente), `CHANGELOG.md` 2026-12-13, recount **1.191 de 1.649** em
    `aiox-runtime.md`/`verification.md`/`architecture/README.md`, taxonomia de
    evidência datada declarada em `docs/README.md`, `pg ^8.23.1` (range, não
    pin) anotado no backlog.

### Registrados, não executados (risco/gate — ver backlog)

- Unificar `validateDestinationContract` (2 formas incompatíveis) e as 3
  cópias de `canonicalJson` — requer testes de equivalência antes; mudança
  estrutural com risco entra como plano, não como alteração silenciosa.
- Papéis/RLS de banco + runner de migrations com ledger — aprovação faz
  parte da decisão AUD9 de DB/auth.
- Identidade/aprovação de credencial verificada na composition root — gated
  AUD9-01/02 (hoje nada está ligado; fail-closed correto).
- Cobertura: sem ferramenta instalada; baseline executada neste ciclo apenas
  como medição (ver §4), **sem gate** por ora. Lint/typecheck: inexistentes —
  honestidade mantida, sem prometer.
- SHA-pinning de actions/imagens: janela de manutenção própria (backlog).

## 4. Validação (executada, com saída)

- Baseline pré-edição: `npm run verify` PASS (164 pass / 2 skipped / 0 fail).
- Pós-edição: `npm run verify` **PASS** — 164 pass / 2 skipped / 0 fail, `VERIFY PASS: structure OK, test suites OK` (suíte runtime inclui o novo caso 403 do recovery-monitor).
- Plantas negativas dos guards novos (executadas e revertidas): (1) link morto plantado em `docs/README.md` → `VERIFY FAIL (1): dead relative link…`, exit 1; (2) título interno de ADR-002 regredido para ADR-001 → `VERIFY FAIL (1): ADR internal title ID mismatch…`, exit 1. Restauradas as cópias — árvore volta a passar nos guards.
- YAML: os 6 workflows + `dependabot.yml` parseados com js-yaml local — `YAML OK`.
- Cobertura (medição, **sem gate**): `node --experimental-test-coverage` sobre as 3 suítes — `postgres-coordination-adapter.mjs` 36,79% linhas / 67,53% branches / 45,83% funcs (local usa fake pool; integração PG real roda no CI `postgres18-integration.yml`), `destination-contract.mjs` 87,23% linhas. Lint/typecheck seguem inexistentes (declarado, não simulado).
- `git diff --stat` revisado (27 arquivos + 2 novos); `.env` segue não rastreado; nenhum valor de secret lido/impresso.

## 5. Pendências que restam (resumo — detalhe no backlog)

**Externas/CEO:** AUD9-01/02 + ratificação ADR-002/ADR-CTO-001/003; LICENSE
e/ou tornar privado; `frameworkProtection`; 32 alertas vendorizados (fonte
`aio-framework`); branch protection mecânica (plano); branches remotas de
evidência (24 não mergeadas, nenhuma removida); confirmar placeholder nunca
foi credencial real; notifications/lint/coverage gates são decisão de equipe,
não deste ciclo.

## 6. Registro e sincronização

- Repo: este relatório + `docs/operations/backlog.md` atualizado (Estado atual,
  Registro datado 2026-12-13, nova seção `## Pendente (externo)`).
- GitHub: branch `fix/maintenance-complete-2026-12-13` → PR → merge após CI;
  links reais no relatório final da sessão.
- Playbook (`aio-setup-playbook`): relatório diário + rotina do aio-hub
  atualizados, com `build_index.py` + `validate.py --strict` (ver §Verificação
  do playbook).
- Notion: registro público-seguro via MCP quando disponível; indisponível =
  bloqueio declarado, nunca sync afirmado sem evidência.
- Dropbox: cópia deste relatório em `registros-manutencao-2026-12-13/`.
