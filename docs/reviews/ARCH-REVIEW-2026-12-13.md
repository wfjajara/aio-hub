# Architecture review — aio-hub (2026-12-13)

Lens: AIOX architecture (Aria role), read-only. Method note: the delegated
subagent execution failed (platform error); this review was produced by the
main agent under the architecture lens and is not claimed as an independent
reviewer. Baseline evidence: `npm run verify` PASS before edits
(164 pass / 2 skipped PG18 / 0 fail).

## Findings

- MÉDIA — `docs/README.md` (índice) não seguia o template estate de 7 seções e
  linkava 5 arquivos de `governance/` movidos ao vault privado (PRs #38/#39):
  links quebrados na árvore pública. **Corrigido nesta rodada** (reestruturação
  + ponteiro para `governance/README.md`).
- MÉDIA — `scripts/verify.mjs` não checava os guardas P2 do padrão
  (links do índice, ADR duplicado, `.env` rastreado, mojibake em docs vivas).
  **Corrigido nesta rodada**, com teste negativo executado (planta U+FFFD →
  VERIFY FAIL → restaura).
- ALTA (reservado CEO/owner) — AUD9-01/AUD9-02: mecanismo de
  reservation/fencing sem ADR ratificado; composition root ausente por desenho
  fail-closed. Não implementar sem ratificação (`docs/operations/backlog.md`).
- MÉDIA (reservado) — `.aiox-core/` vendorizado ≈71% dos arquivos; decisão
  submódulo/dependência/upgrade é ADR separado (`aiox-runtime.md`).
- MÉDIA — divergência de runtime Node: `>=22`/`.nvmrc=22` × Vercel 26.x ×
  workflows 22 (registrada em `VERCEL-PRIVATE-STAGING-001.md`).
- BAIXA — `schemas/` só com README; contratos vivem em `src/p0/*contract*.mjs`
  + prosa em `docs/`. Naming EN/PT misto: padronizar apenas arquivos novos.

## Positivos verificados

Workflows com `permissions:` mínimo, `timeout-minutes` e
`persist-credentials: false` (5/5); Dependabot restrito a raiz + actions
(vendor fora de escopo); desenho fail-closed coberto por suítes amplas.
