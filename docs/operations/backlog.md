# Backlog operacional — aio-hub

Documento vivo de pendências (padrão P1 do `aio-setup-playbook`). Evidências históricas
datadas **não** são movidas nem reescritas; este backlog apenas consolida por referência.

Rotina diária do agente único `repo-maintainer` para este repo (canônica no playbook):
`aio-setup-playbook/aiox/aio-hub-maintenance-routine.md`.

## Estado atual

- Data: 2026-12-13 — manutenção completa autorizada nesta sessão (prompt `aiox-prompt-manutencao-completa`, equipe AIOX: arquitetura, segurança/dados, QA/DevOps em paralelo via subagentes read-only).
- Gate local: `npm run verify` PASS na baseline pré-edição (164 pass / 2 skipped de integração PG18 sem `P0_DATABASE_URL` / 0 fail); reexecutado após as edições — evidência em `docs/reports/2026-12-13-manutencao-completa.md`.
- CI: 6 workflows no total (5 de suíte + `verify.yml`); SEC-REV-001 retargetizado para `main`+PR neste ciclo (antes só disparava no branch deletado — a afirmação anterior "os 5 disparam em main" estava errada para ele). Sinal só é válido com run id registrado no relatório da rodada.
- Bloqueios externos (CEO/owner): AUD9-01/AUD9-02 (mecanismo + ADR ratificado), ADR-CTO-001/003, `LICENSE`/visibilidade, `frameworkProtection`, majors vendorizados (tratar no repo-fonte `aio-framework`) e branch protection mecânica (plano GitHub) — detalhados em `## Pendente (externo)` ao final.

## Resolvido na rodada de estruturação 2026-12-12 (commit(s) desta rodada)

- [x] **ALTA — CI não rodava em `main`** (5 workflows presos a branches feat/fix já mergeadas):
  `main` adicionado aos gatilhos `push` (e ao `pull_request` do orchestrator); `workflow_dispatch`
  adicionado a `p0-contract-tests.yml` e `runtime-tests.yml` (os demais já tinham).
- [x] **ALTA — commit `acd590b` (alias `npm test`) não publicado**: publicado para `origin/main`
  após `npm test` verde nesta rodada.
- [x] **P0 — índice de docs incompleto**: `docs/README.md` agora indexa as 10 áreas; README mínimo
  criado em `agents/ architecture/ governance/ implementation/ inventory/ reviews/ security/`.
- [x] **P0/P1 — docs operacionais ausentes**: criados `backlog.md` (este), `verification.md`,
  `env-baseline.md`, `aiox-runtime.md`.
- [x] **P0 — `.env.example` desalinhado**: reestruturado em "Produto" (real) × "Template AIOX/tooling
  (não usado pela aplicação)"; `VERCEL_ENV` documentada. Valores não-vazios são placeholders legíveis
  (`change-this-local-development-password`) — confirmar que nunca foram credenciais reais (CEO).
- [x] **P1 — ausentes**: `CHANGELOG.md`, `.editorconfig`, `.nvmrc`, `scripts/verify.mjs`
  (`npm run verify`), seção de quickstart/verificação no `README.md` raiz.
- [x] **P1 — `tests/README.md` desatualizado** ("No tests have been executed..."): corrigido.
- [x] **Config legada p/ Windows**: `.aiox-core/core-config.yaml` — `docker_mcp.enabled=false`,
  `coderabbit_integration.enabled=false` (sem Docker MCP/CodeRabbit-WSL neste ambiente; CEO aprovou).
- [x] **P2 — higiene**: `.gitignore` deduplicado e ampliado (`.npmrc`, `id_rsa*`, `*.p12/*.pfx`,
  `.netrc`, `.aws/`, `credentials.json`, `*service-account*.json`, `.envrc`, `*.kdbx`, `*.token`);
  `persist-credentials: false` + `timeout-minutes` nos workflows tocados; `.github/dependabot.yml` criado.
- [x] **Branches remotas já mergeadas em `main` removidas** (tips registrados na rodada):
  `feat/aio-hub-durable-vertical-slice-001`, `feat/p0-blocker-resolution-isolated-001`,
  `fix/sec-rev-001-immediate-revocation`, `governance/ceo-engineering-authority-001`.
  Recriáveis a partir dos SHAs registrados no relatório da rodada (Notion/playbook).
- [x] **`pg` formalizado**: devDependency `pg@8.16.3` pinada no `package.json` raiz (lockfile
  regenerado, corrige também o drift `engines 22.x`→`>=22`); workflows de integração PG usam
  `npm ci` em vez de `npm install --no-save` (um deles instalava `pg` *latest* sem versão).
  **Correção 2026-12-13:** hoje o `package.json` declara `pg ^8.23.1` (range; lockfile resolve
  8.23.1 com integridade e CI usa `npm ci`) — não tratar como pin exato (ver `verification.md`).
- [x] **Encoding**: verificado em bytes — docs do projeto são UTF-8 estrito válido, sem
  double-encoding e sem U+FFFD (sinais anteriores eram artefato de codepage do PowerShell).

## ALTA — pendente (decisão/implementação de produto)

- [ ] **AUD9-01** — reservation/fencing: mecanismo concreto revisado+ratificado+provado ainda aberto
  (`docs/decisions/README.md`, `docs/audit/README.md`). Não implementar sem ADR ratificado.
- [ ] **AUD9-02** — manter separado de AUD9-01 (dependências distintas de contrato/ratificação do owner).
- [ ] **Dependabot (32 alertas abertos verificados via API em 2026-12-13: 24 high + 8 medium; 0 PRs abertos)** — todos em manifests
  vendorizados (`.aiox-core/`, `health-dashboard/`): `tar`, `vite`, `react-router*`, `js-yaml`,
  `cross-spawn` (critical dev-scope), etc. Parcial nesta rodada: `npm audit fix` (não-breaking,
  lockfile-only) no `health-dashboard` reduziu seus alertas de 14 → 2 (restantes exigem major
  `react-router*` validado). PRs cujos fixes já entraram via audit-fix podem ser fechados pelo
  mantenedor após confirmar per-PR. Majors (ex.: PR#21 `tar 8.0.2`, PR#24 vite/esbuild) exigem
  validação separada; não mergear em lote. `.aiox-core/package-lock.json` (raiz do snapshot):
  tratar via upgrade do snapshot/dependabot agrupado pelo novo `dependabot.yml`.
  **Atualização 2026-12-13:** a triagem estate fechou os PRs vendorizados #26/#29–#37 como superseded/fora de escopo; restava apenas o #40 (`tar` em `/.aiox-core`), fechado nesta rodada como fora de escopo (snapshot congelado 5.4.1) — alertas restantes em `.aiox-core` tratam-se no repo-fonte `aio-framework`, não por PR de cópia vendorizada.
- [ ] **Branch protection / secret scanning indisponíveis no plano atual** (403 — GitHub Pro/GHAS):
  `CONTRIBUTING.md` ("merge só com checks verdes") é hoje regra de processo, não mecânica.
  Compensação: `verify.mjs` local + revisão do mantenedor; decisão de plano é do CEO.
  **Atualização 2026-12-13:** secret scanning + push protection + Dependabot alerts/security updates foram HABILITADOS no GitHub (ver registro datado abaixo); segue pendente apenas a branch protection mecânica (depende do plano).
- [x] **PR #8 (draft)** `docs/readme-institutional-authority-2026-11-27`: **fechado como superseded na onda estate de 2026-12-13** (ver registro datado) — nenhum merge forçado; a branch de evidência permanece inventariada abaixo.

## MÉDIA — pendente

- [ ] **ADR-CTO-001 / ADR-CTO-003 não ratificados** (decisão do owner). **Colisão de ID `ADR-001`: resolvida em 2026-12-13** — commit `c803ea1` renumerou a duplicata para `ADR-002` (numeração sequencial única + índice em `docs/decisions/README.md`); a ratificação dos ADRs segue pendente e não deve ser presumida.
- [ ] **Composition root/entrypoint ausente** (por desenho fail-closed): handlers em `api/` só são
  instanciados em testes; ligar `api/`+`src/`+`db/` exige DB+auth aprovados (AUD9) — não inventar fiação.
- [ ] **Actions sem `npm ci` nos demais workflows** (p0/runtime/orchestrator rodam sem instalar nada —
  hoje OK por zero deps de produção; se entrarem deps, padronizar `npm ci`).
- [ ] **Cobertura/lint**: sem ferramenta de coverage nem lint (apesar de `CONTRIBUTING.md` citar lint);
  integração PG18 pula silenciosamente sem `P0_DATABASE_URL` — verde ≠ exercitado. Registrar baseline.
- [ ] **LICENSE**: repo **público** na API do GitHub (verificado 2026-12-13: `visibility=PUBLIC`);
  `"private": true` no `package.json` só bloqueia publicação npm. Decisão legal do CEO
  (proprietário explícito × licença aberta × tornar privado) — **não** presumir MIT.
- [ ] **`frameworkProtection: false`** em `.aiox-core/core-config.yaml:371`: confirmar intenção
  (projeto × modo contribuidor) antes de ligar deny-rules.
- [ ] **Runtime Node**: `>=22` (package.json) × Vercel Node 26.x × workflows Node 22 — divergência
  registrada em `VERCEL-PRIVATE-STAGING-001.md`; `.nvmrc=22` criado nesta rodada como baseline local.
- [ ] **`schemas/` vazio** (só README); contratos vivem em `src/p0/*contract*.mjs` + prosa em `docs/`.
- [ ] **Reviews v1.0/v1.1** (`docs/reviews/`): marcar v1.0 como `SUPERSEDED` por v1.1 somente com
  confirmação do owner.
- [ ] **Falhas de CI em 2026-12-11** (p0/postgres18/sec-rev-001 no tip de
  `fix/sec-rev-001-immediate-revocation`, depois mergeada): investigar antes de confiar no sinal.
- [ ] **`.aiox-core` vendorizado (71% dos arquivos)**: decisão submódulo/dependência/upgrade é ADR
  separado (ver `aiox-runtime.md`); não des-trackear nesta rodada.

## BAIXA — pendente

- [ ] Naming misto de docs (UPPER-CASE predominante × minúsculos) e idioma misto EN/PT: padronizar
  apenas arquivos **novos**; não renomear históricos.
- [ ] Actions/imagens sem pin por SHA/digest: pinar quando houver janela de manutenção de CI.
- [ ] Consolidar os 5 workflows num `ci.yml` único: opcional; triggers em `main` já restauram o sinal.
- [ ] **Flake SEC-REV-001/PG18 (observado 2026-12-13)**: no merge `eafc0c6`, o run do SEC-REV-001 em push na `main` falhou 2 testes de integração (`durable approved destination contract…`, `PostgreSQL 18 integration…concurrency`) enquanto o mesmo commit passou no PR (#42), no workflow postgres18-integration da `main` e no rerun do próprio SEC-REV-001. Hipótese: timing de concorrência sob service container. Próximo passo: reproduzir com log quando recorrer; não tratar 1ª falha isolada como regressão sem rerun.

## Branches remotas não mergeadas (inventário 2026-12-12 — nenhuma removida)

- Dependabot (14): ligadas aos PRs #10–#13, #16–#26 — destino após triagem ALTA acima.
- Evidência/preservação: `preserve/pr-7-audit-38704b4`, `aio-validation/orchestrator-exact-80049c1`,
  `audit/p0-technical-execution-checkpoint-001` — são evidência; não apagar sem confirmação de consumo.
- Docs/feat/fix/sma: `docs/aud9-03-08-resolution-specification-001`,
  `docs/readme-institutional-authority-2026-11-27` (PR#8 draft), `docs/sec-rev-001-external-review-package`,
  `feat/dropbox-sync-engine-readonly-v0.1`, `feat/unified-portal-modular-workspace-v1`,
  `fix/sec-rev-001-fail-closed-admission-v2`, `sma/continuous-sync-design-v1.0`, `sma/global-sync-v1.0`.

## Daily inspection 2026-12-12 (repo-maintainer)
- Inspected: branch main sync 0/0, working tree clean, no stash/conflicts, .env untracked, last commit 6312cb1.
- Classification: no new CRITICA. ALTA pending (unchanged): AUD9-01/AUD9-02 (aguardam ADR/ratificacao), Dependabot em manifests vendorizados (majors exigem validacao separada), branch protection/secret scanning indisponiveis no plano atual, PR #8 draft nao mergear automaticamente.
- MEDIA/BAIXA: LICENSE ausente (decisao CEO); workflows existentes (orchestrator/p0/runtime/postgres/sec-rev) sem ci.yml dedicado - funcional, nao forcar renomeacao.
- Validation: npm run verify (ver relatorio diario no playbook).

## Registro 2026-12-13 (onda estate - manutencao)

- [x] **Secret scanning + push protection + Dependabot security updates habilitados** no GitHub (security_and_analysis = enabled nos tres) e Dependabot alerts ativados - ver padrao em aio-setup-playbook/aiox/repo-structure-standard.md (secao seguranca de repositorio).
- [x] **PRs draft obsoletos de 2026-11-27 fechados como superseded** quando aplicavel (conteudo ja incorporado em main); nenhum merge forcado.
- [x] **Correcoes seguras desta onda** aplicadas e verificadas localmente (verify ALL OK onde existe).

## Registro datado

### 2026-12-13 — continuação de manutenção (equipe AIOX, autorização CEO)

- [x] **Inspeção com evidência**: `main` sincronizada `0/0`, working tree limpo, 1.643 arquivos versionados; baseline local `npm run verify` PASS (164 pass / 2 skipped PG18) antes de qualquer edição. Único PR aberto: #40 (Dependabot, `tar` vendorizado); nenhuma issue aberta.
- [x] **Três lentes AIOX (somente leitura)**: arquitetura/segurança/QA — relatórios em `docs/reviews/ARCH-REVIEW-2026-12-13.md`, `docs/reviews/SEC-REVIEW-2026-12-13.md`, `docs/reviews/QA-REVIEW-2026-12-13.md`. Nota de honestidade: as execuções via subagentes falharam (erro de plataforma); as revisões foram refeitas pelo agente principal nas três lentes — não foram passadas como "equipe independente" sem evidência.
- [x] **`docs/README.md` ao template estate** (7 seções na ordem do padrão) e **links quebrados de `governance/` corrigidos** — registros internos movidos ao vault privado (PRs #38/#39); árvore pública mantém apenas o aviso em `governance/README.md`.
- [x] **`scripts/verify.mjs` endurecido** (conformidade P2 do padrão): links obrigatórios em `docs/README.md`, ADR com ID duplicado, `.env` rastreado pelo git e mojibake/U+FFFD em docs vivas. `LICENSE` registrada como exceção declarada (decisão CEO pendente — não presumir).
- [x] **PR #40 do Dependabot fechado como fora de escopo** (`tar` em `.aiox-core` vendorizado/congelado 5.4.1; correção no repo-fonte `aio-framework`) — nenhum merge de major em lote.
- [x] **Relatório datado** em `docs/reports/2026-12-13-manutencao-continuacao.md`; sincronização no `aio-setup-playbook` (relatório diário + validação), Notion (versão público-segura) e Dropbox (`registros-manutencao-2026-12-13/`).
- [ ] **Pendente (externo/CEO/owner)**: AUD9-01/AUD9-02; ratificação ADR-CTO-001/003; `LICENSE`; `frameworkProtection: false` (confirmar intenção); majors vendorizados no repo-fonte; branch protection mecânica (plano GitHub); branches remotas de evidência/Dependabot (nenhuma removida nesta rodada).

### 2026-12-13 — manutenção completa (prompt `aiox-prompt-manutencao-completa`; alvo por descoberta automática: repo atual)

- [x] **Inspeção**: `main` @ `d0a8dd4` sincronizada `0/0`, 1.647 arquivos versionados (1.191 em `.aiox-core/`), 0 PRs e 0 issues abertos, visibilidade **PUBLIC** (API), secret scanning/push protection/Dependabot **enabled**; baseline `npm run verify` PASS (164/2 skipped/0 fail) pré-edição. Relatório completo: `docs/reports/2026-12-13-manutencao-completa.md`.
- [x] **Três lentes em paralelo via subagentes read-only** (arquitetura; segurança+dados; QA/DevOps): sem P0 de produto — desenho fail-closed honesto. Consolidação no relatório datado acima.
- [x] **P0/P1 corrigidos (safe-now)**: workflow SEC-REV-001 retargetizado de branch deletado para `main`+PR; novo `.github/workflows/verify.yml` roda o gate canônico em CI (antes só local); propagação da renumeração ADR-001→ADR-002 (título interno, status no índice, refs em docs vivas — ref histórica em `docs/audit/AUD9-01-...:34` anotada, não reescrita); visibilidade declarada corrigida para a realidade PUBLIC (`README.md`, `SECURITY.md` + guarda no verify); `.gitignore` + padrões de credenciais (`.pgpass`, `.ssh/`, `.kube/`, `*.jwk`, `*.p8`, `oauth*.json`, `.vercel/`) com guarda no verify; `P0_DATABASE_URL` comentada no `.env.example`; `npm ci` nos workflows p0/runtime (orchestrator roda em container read-only — exceção registrada); branches mortas de trigger removidas dos 4 workflows; `api/health.mjs` sem `environment` público; recovery-monitor 401 (não autenticado) × 403 (autenticado sem scope) com teste; README/CONTRIBUTING/CHANGELOG/contagens (1.649) reconciliados com a realidade.
- [x] **`scripts/verify.mjs` endurecido** (fail-closed): raiz-relativo via `import.meta.url`; git falho = FAIL; chaves `.env.example` ativas × comentadas; paths P2 obrigatórios; ADR ID interno/índice/refs; links relativos mortos em docs vivas; mojibake em `docs/` inteiro; TODO/FIXME zerado em `src/api/tests/scripts`; frases obsoletas de privacidade. Gate que falha plantado = ver relatório.
- [ ] **P1 registrados (não executados — risco estrutural ou gated AUD9)**: unificar os 2 `validateDestinationContract` + 3 cópias de `canonicalJson` (requer testes de equivalência primeiro); modelo de papéis/RLS no banco + runner de migrations com ledger (draft seguro em DB isolado; aprovação = AUD9); identidade/aprovação derivadas de credencial verificada na composition root (nunca booleanos do chamador); baseline de cobertura com `node --experimental-test-coverage` sem gate por ora. Detalhe no relatório datado.
- [ ] **Pendente (externo/CEO/owner)**: ver seção abaixo.

## Pendente (externo)

Só o que depende de terceiro/CEO/owner — nada aqui é safe-now:

- [ ] **AUD9-01/AUD9-02**: mecanismo concreto revisado+ratificado+provado; composition root só depois (hoje fail-closed por desenho). Próximo passo: ratificação do ADR-002 pelo owner.
- [ ] **ADR-CTO-001/003**: ratificação do owner (status hoje: não ratificados; ADR-002 segue DRAFT).
- [ ] **LICENSE e/ou tornar o repo privado**: decisão legal do CEO. Repo está PUBLIC; `"private": true` no `package.json` não muda isso. Não presumir MIT.
- [ ] **`frameworkProtection: false`** (`.aiox-core/core-config.yaml`): confirmar intenção (projeto × contribuidor) antes de ligar deny-rules.
- [ ] **32 alertas Dependabot** (24 high/8 medium, todos em manifests vendorizados `.aiox-core/`): tratar no repo-fonte `aio-framework` e re-sincronizar o snapshot; não abrir PR por cópia.
- [ ] **Branch protection mecânica**: depende do plano GitHub (processo hoje; compensação = `verify.yml` + revisão).
- [ ] **Branches remotas**: 24 não mergeadas (evidência/Dependabot/`sma/*`/`feat/*`) — nenhuma removida sem confirmação de consumo; inventário em `## Branches remotas não mergeadas` acima.
- [ ] **Confirmar que o placeholder** `change-this-local-development-password` nunca foi credencial real (git history scan único) e que nenhum tooling local consome as 16 chaves template do `.env.example` antes de removê-las.
- [ ] **Reviews v1.0 → SUPERSEDED por v1.1** (`docs/reviews/`): só com confirmação do owner.
