# Env baseline — aio-hub

Fonte única de ambiente do **produto** (`.env.example` espelha esta tabela). Perfil da máquina
(não duplicar localmente): `aio-setup-playbook/profiles/wfjajara-windows.md`.

## Variáveis do produto (usadas por compose/código/testes)

| Variável | Usada por | Obrigatória |
|---|---|---|
| `POSTGRES_USER` | `compose.yaml` (default `aiohub`) | não (tem default) |
| `POSTGRES_PASSWORD` | `compose.yaml` (`${:?}` — falha sem valor) | **sim** (local; nunca reutilizar fora da máquina) |
| `POSTGRES_DB` | `compose.yaml` (default `aiohub_dev`) | não |
| `POSTGRES_PORT` | `compose.yaml` (default `5432`, bind `127.0.0.1`) | não |
| `P0_DATABASE_URL` | `tests/p0/postgres18.integration.test.mjs`, `tests/p0/sec-rev-001-generation.integration.test.mjs` | só p/ integração PG real; vem **comentada** no `.env.example` (sem ela, testes pulam em vez de falhar com auth contra um DB que não foi iniciado com o placeholder) |
| `VERCEL_ENV` | plataforma (Vercel) — **não** exposto no payload público de `api/health.mjs` (removido 2026-12-13: fingerprinting desnecessário) | não |

## Template AIOX/tooling (NÃO usado pela aplicação)

Chaves de provedores/ferramentas (API keys, Supabase, deploy etc.) que existiam no
`.env.example` anterior pertencem ao template do framework/tooling local (`.aiox-core`/MCPs),
**não** ao produto `aio-hub` (zero referências em `src/ api/ tests/ scripts/ db/ config/
public/`). Foram mantidas no `.env.example` apenas sob cabeçalho explícito, para não quebrar
tooling que as leia do `.env` local; remoção definitiva exige confirmar que nenhum tooling as
consome (ver `backlog.md`).

## Regras

- `.env` local é ignorado pelo git (`.gitignore:2`) e **nunca** commitado; segredos não vão
  para o repositório nem para relatórios (só nomes de chaves).
- Valores não-vazios do `.env.example` são placeholders legíveis de desenvolvimento local.
- Subir banco local: `docker compose up -d` (imagem `postgres:18`, somente loopback).
