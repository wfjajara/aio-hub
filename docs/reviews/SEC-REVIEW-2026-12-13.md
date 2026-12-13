# Security review — aio-hub (2026-12-13)

Lens: AIOX security, read-only. Method note: the delegated subagent execution
failed (platform error); produced by the main agent under the security lens,
not claimed as an independent review. Evidence: `gh pr list`
(1 aberto: #40 vendorizado), grep nos 5 workflows, `scripts/verify.mjs`.

## Findings

- MÉDIA — alertas Dependabot em manifests vendorizados (`.aiox-core/`):
  ruído de cópia; tratar no repo-fonte `aio-framework`. **Ação desta rodada:**
  PR #40 (`tar` em `/.aiox-core`) fechado como fora de escopo, sem merge.
- MÉDIA (reservado CEO) — placeholders não-vazios em `.env.example`
  (`change-this-local-development-password`): confirmar que nunca foram
  credenciais reais (já rastreado no backlog, ALTA/P0).
- MÉDIA (reservado CEO) — branch protection mecânica indisponível no plano
  atual; regra de `CONTRIBUTING.md` é de processo. Secret scanning + push
  protection + Dependabot alerts/security updates foram habilitados em
  2026-12-13 (ver backlog).
- BAIXA — actions sem pin por SHA/digest: pinar em janela de manutenção de CI
  (já no backlog).
- Reservado — `frameworkProtection: false` em
  `.aiox-core/core-config.yaml`: confirmar intenção antes de ligar deny-rules.

## Positivos verificados

`.env` ignorado e não rastreado (guard adicionado ao verify nesta rodada);
workflows com bloco `permissions:` mínimo, `timeout-minutes` e
`persist-credentials: false` (5/5); `.gitignore` cobre padrões de credenciais;
superfícies fail-closed (auth do recovery monitor, contratos P0) cobertas por
testes verdes.
