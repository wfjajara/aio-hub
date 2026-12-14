# AIOX runtime — aio-hub

- **Versão/modo**: AIOX `5.4.1`, modo `project-development`, instalado em 2026-12-11
  (commit `27d20be` — "install AIOX runtime 5.4.1 (project-development)").
- **Natureza**: `.aiox-core/` neste repo é um **snapshot vendorizado** do framework
  (1.191 de 1.651 arquivos versionados; recount 2026-12-13 via `git ls-files` no ciclo de manutenção completa), não submódulo nem dependência npm do produto
  (o produto não importa nada de `.aiox-core`). Upgrade = reinstalar/regenerar o snapshot
  a partir da fonte do framework — nunca editar o snapshot como se fosse código do projeto.
- **Editável (L3)**: `.aiox-core/core-config.yaml`, `agents/*/MEMORY.md` e exceções listadas
  em `core-config.yaml` → `boundary.exceptions`.
- **Não editar manualmente (L1/L2)**: `.aiox-core/core/**`, `constitution.md`,
  `development/{tasks,templates,checklists,workflows}/**`, `infrastructure/**`.
  Referência: Constituição AIOX e `.claude/rules/agent-authority.md` do playbook.
- **Reconciliação Windows (2026-12-12)**: `mcp.docker_mcp.enabled=false` e
  `coderabbit_integration.enabled=false` — este ambiente Windows não tem Docker MCP/
  CodeRabbit-WSL; flags legadas desabilitadas (aprovado pelo CEO) em vez de fingir suporte.
- **Proteção de framework (2026-12-13)**: `boundary.frameworkProtection=true` ligado com aprovação explícita do CEO (modo projeto; deny rules L1/L2 ativas — ver `backlog.md`).
- **Skills/agentes**: `.agents/`, `.claude/`, `.codex/`, `.cursor/`, `.antigravity/`,
  `.gemini/`, `.kimi/` acompanham o snapshot; o agente de manutenção é o **único**
  `repo-maintainer` (não criar outro) — rotina canônica em
  `aio-setup-playbook/aiox/aio-hub-maintenance-routine.md`.
