# Review 2026-12-12 — Inventário, auditoria e estruturação do aio-hub

> Relatório formal da rodada de inventário + auditoria multi-lente + revisão executada
> em 2026-12-12 (autorizada pelo CEO). Natureza: registro de evidência — não reescreve
> documentos históricos; pendências vivas ficam em `../operations/backlog.md`.

## 1. Inventário (snapshot da auditoria)

| Item | Evidência |
|---|---|
| Arquivos versionados | 1.668; `.aiox-core/` 1.191 (71%, snapshot vendorizado), `docs/` 86 `.md` em 10 áreas, código/testes ~105 |
| Topo do repo | `api/ src/ db/ config/ public/ schemas/ scripts/ tests/ docs/ repository-blueprints/ .github/` + agentes vendorados |
| Testes | 24 arquivos (`p0/runtime/orchestrator`), 166 `test()` via `node --test`, zero deps de produção |
| CI | 5 workflows (p0, runtime, orchestrator, postgres18, sec-rev-001), todos `permissions: contents: read` |
| Git | `main` ahead 1 (`acd590b`) no início; 31 refs remotas; 15 PRs abertos (14 Dependabot + draft #8) |
| Segredos | `.env` local presente, ignorado (`.gitignore:2`) e **não** versionado; nenhum segredo em histórico |
| Dependências | Raiz sem deps; 64 alertas Dependabot **somente** nos manifests vendorizados (`.aiox-core`) |

## 2. Auditoria (3 lentes independentes, read-only)

1. **Estrutura/docs** — índice de docs cobria 3 de 10 áreas (72 de 82 docs sem referência em
   índice); sem `backlog/verification/env-baseline/aiox-runtime`; `.env.example` genérico AIOX
   (15 chaves com zero uso no produto); README raiz sem quickstart/mapa completo.
2. **Git/CI/deps/segurança** — nenhum workflow rodava em `main` (presos a branches feat/fix
   já mergeadas); 14 PRs Dependabot abertos incl. critical dev-scope (`cross-spawn`);
   branch protection/secret scanning indisponíveis no plano (403); `.gitignore` sem padrões
   de credenciais (`.npmrc`, `id_rsa`, `*.p12` não ignorados); `pg` via `npm install --no-save`
   (um workflow com *latest* sem versão).
3. **Código/produto** — **nenhuma crítica confirmada**: defaults fail-closed corretos
   (handlers 503 sem DB/auth aprovados; orquestrador nega por padrão; compose exige senha e
   bind só loopback); zero TODO/FIXME no produto. ALTAs estruturais: sem composition root
   (por desenho até AUD9), como-rodar enterrado/desatualizado, framework vendorizado sem
   fronteira documentada.

Contradição investigada e resolvida: sinais de “mojibake” nos docs eram artefato de codepage
do PowerShell — verificação em bytes provou UTF-8 estrito válido, sem double-encoding/U+FFFD.
Nenhum documento de governança foi alterado por encoding.

## 3. Revisão e correções aplicadas (commits `b05c691` + `0141b6e`, sobre `acd590b`)

| Sev. | Achado | Correção | Status |
|---|---|---|---|
| ALTA | CI sem sinal em `main` | Triggers `main` + `workflow_dispatch`, timeouts, `persist-credentials: false`; `npm ci` nos workflows PG | IMPLEMENTED |
| ALTA | Índice/docs operacionais ausentes | `docs/README.md` completo (10 áreas) + READMEs mínimos; `backlog.md`, `verification.md`, `env-baseline.md`, `aiox-runtime.md` | IMPLEMENTED |
| ALTA | `.env.example` desalinhado | Seções produto × template AIOX; `VERCEL_ENV` documentada | IMPLEMENTED |
| ALTA | Commit `acd590b` não publicado | Publicado após `npm test` verde | VERIFIED |
| MÉDIA | `pg` ad-hoc `--no-save` | devDependency `pg@8.16.3` pinada + lockfile regenerado | IMPLEMENTED |
| MÉDIA | `.gitignore` duplicado/com lacunas | Deduplicado + padrões de credenciais | IMPLEMENTED |
| MÉDIA | Config legada (Docker MCP/CodeRabbit-WSL) | Desabilitadas no `core-config.yaml` p/ este Windows (CEO) | IMPLEMENTED |
| MÉDIA | Dependabot health-dashboard (14 alertas) | `npm audit fix` não-breaking, lockfile-only → 2 restantes (majors) | IMPLEMENTED |
| MÉDIA | Branches mergeadas acumulando | 4 branches deletadas com SHAs registrados (`f79bdb4` `71d3ca7` `290cc7a` `c83ead9`) | IMPLEMENTED |
| BAIXA | `tests/README.md` desatualizado; sem CHANGELOG/editorconfig/nvmrc/verify | Corrigido/criados; gate `scripts/verify.mjs` | IMPLEMENTED |

Limites respeitados: nenhuma lógica de produto, nenhuma renumeração de ADR, nenhuma
remoção de branch não-mergeada, nenhum documento histórico movido/reescrito.

## 4. Evidência de validação

- `npm run verify` → **PASS**: estrutura OK; **164 pass, 2 skipped** (integração PG18 sem
  `P0_DATABASE_URL` — verde ≠ exercitado, documentado), **0 fail**.
- YAML dos 5 workflows + `.github/dependabot.yml` parseado OK.
- `git status` limpo; `main` sincronizada `0/0` com `origin/main` após push.
- Alertas Dependabot no rescan pós-push: **64 → 30** (restantes nos manifests vendorizados).
- Rotina diária do bot `repo-maintainer` e padrão salvos no `aio-setup-playbook`
  (`aiox/aio-hub-maintenance-routine.md`, commit `cd32c25`); registro Notion
  `AIO All-Repos Sync` criado e confirmado por readback.

## 5. Pendências (não resolvidas nesta rodada — backlog vivo)

ALTA: AUD9-01/AUD9-02; majors Dependabot (validação separada); PR #8 draft; plano GitHub
(production/secret scanning). MÉDIA: ratificação ADR-CTO-001/003 e colisão ADR-001;
LICENSE (decisão legal); `frameworkProtection`; coverage/lint; `schemas/` vazio;
confirmar placeholders do `.env.example`. Detalhamento completo e classificação em
[`../operations/backlog.md`](../operations/backlog.md).

## 6. Estados (vocabulário do repo)

IMPLEMENTED (correções da seção 3) · TESTED (`verify` local) · VERIFIED (sync 0/0 +
readbacks) · SYNCED (GitHub hub/playbook + Notion). Nada aqui afirma capacidade de
produção: runtime/deploy/integrações live permanecem **não estabelecidos** (ver README raiz).
