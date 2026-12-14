# Pendências aprovadas e resolvidas — aio-hub — 2026-12-13

Adendo datado ao ciclo de manutenção completa (`2026-12-13-manutencao-completa.md`).
Após o relatório final, o CEO autorizou explicitamente resolver as pendências
externas e escolheu, via questionário estruturado:

1. **LICENSE/visibilidade:** manter público + `LICENSE` MIT.
2. **AUD9:** ratificar somente o ADR-002 (implementação continua exigindo autorização própria).
3. **Proteções:** ligar `frameworkProtection` e branch protection na `main`.
4. **Branches:** apagar somente as já mergeadas.

## Aplicado neste ciclo

| Item | Ação | Evidência |
|---|---|---|
| LICENSE | `LICENSE` MIT criada (Copyright 2026 wfjajara); exceção removida do `verify.mjs` (LICENSE agora no required) | verify local + CI do PR |
| ADR-002 | Status → **RATIFIED pelo CEO em 2026-12-13**, v1.0, adendo de ratificação no corpo; índices atualizados. Implementação AUD9-01 **não** executada | `docs/decisions/ADR-002-…`, `docs/decisions/README.md` |
| frameworkProtection | `boundary.frameworkProtection: false → true` em `.aiox-core/core-config.yaml` (path L3 editável) | diff do PR; `aiox-runtime.md` reconciliado |
| Branch protection | Habilitada via API em `main`: checks obrigatórios strict = `verify`, `p0-contract-tests`, `runtime-tests`, `orchestrator-acceptance`, `postgres18-integration`, `postgres18`; force-push e deleção bloqueados | GET protection pós-PUT (ver relatório da sessão); plano GitHub permitiu (antes 403) |
| Placeholder de senha | Confirmado: introduzido em `c5fc3ce` como template; `.env` nunca rastreado na história (`git log -- .env` vazio) — nunca foi credencial real neste repo | comandos no relatório da sessão |
| Reviews v1.0 | Banners aditivos `SUPERSEDED by v1.1` nos 2 pacotes v1.0 + nota no índice | diff do PR |
| Branches mergeadas | Deleção das remotas já mergeadas (dependabot checkout/pg + fix deste ciclo) via API/git push | `git branch -r --merged` antes/depois |
| Checks obrigatórios × path-filters | `paths:` removidos dos 5 workflows de suíte — com checks obrigatórios, PR só-docs nunca dispararia os workflows exigidos e travaria | YAML parseado; CI do PR com os 6 contextos |

## Não executado (registrado)

- Implementação AUD9-01/composition root — exige autorização própria (escolha explícita do CEO: só ratificar).
- 32 alertas Dependabot vendorizados (`.aiox-core/`) — correção no repo-fonte `aio-framework`, não por PR de cópia.
- Branches não mergeadas (evidência/preserve/docs/feat/sma/security) — mantidas por escolha explícita.
- Poda das 16 chaves template do `.env.example` — mantidas (padrão estate: bloco vendor após separador; `.env` local existente não é afetado pelo exemplo).

## Validação

Gate local (`npm run verify`) e CI do PR neste ciclo; merge somente com checks verdes (agora também mecânicos via branch protection). Recount final: 1.191 de 1.651 arquivos versionados.
