# Contribuindo

- Branches curtas a partir da branch padrão (`feat/<slug>` ou `fix/<slug>`); PRs pequenos e com prazo.
- Nunca commite segredos, tokens ou arquivos `.env`.
- Rode `npm run verify` (gate canônico: sanidade estrutural + suítes) antes de abrir o PR. Lint/typecheck/coverage ainda não estão configurados — não declare que passaram (ver `docs/operations/verification.md`).
- Merge somente com checks verdes (enquanto o GitHub Actions estiver bloqueado por billing, revisão manual explícita do mantenedor).
