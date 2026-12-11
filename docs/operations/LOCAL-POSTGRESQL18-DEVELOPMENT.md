# Local PostgreSQL 18 Development Environment

**Status:** Implemented as repository configuration; runtime execution and local verification remain pending.
**Cost:** No hosted database or paid service is required.
**Scope:** Local development and isolated automated integration tests only.
**Authority:** This configuration does not authorize production use, external connectivity, deployment, or data migration.

## Requirements

- Docker Engine with the Compose plugin (or Docker Desktop with Compose).
- Node.js 22 for the existing test suite.
- Network access only to obtain the official `postgres:18` image and the test-only `pg@8.16.3` package when needed.

## First-time setup

1. Copy `.env.example` to `.env`.
2. Replace `POSTGRES_PASSWORD` with a strong, machine-local development password.
3. Update the password embedded in `P0_DATABASE_URL` to match.
4. Start the service:

```sh
docker compose up -d postgres
docker compose ps
docker compose exec postgres pg_isready -U aiohub -d aiohub_dev
```

The port is bound to `127.0.0.1` only. Do not change it to `0.0.0.0` or expose this database to the public internet. The named volume persists local development data.

## Confirm the server version

```sh
docker compose exec postgres psql -U aiohub -d aiohub_dev -c 'SHOW server_version;'
```

The server must report PostgreSQL 18.x.

## Run the real PostgreSQL integration suite

The repository's PostgreSQL integration test imports the `pg` client dynamically and skips the integration test when `P0_DATABASE_URL` is absent. Install the client as a local, untracked test dependency and run the suite:

```sh
npm install --no-save --package-lock=false pg@8.16.3
```

POSIX shell:

```sh
set -a
. ./.env
set +a
npm run test:p0
```

PowerShell:

```powershell
$env:P0_DATABASE_URL = "postgres://aiohub:YOUR_LOCAL_PASSWORD@localhost:5432/aiohub_dev"
npm run test:p0
```

The integration test asserts PostgreSQL 18+, applies the repository migrations to the configured database, and exercises concurrency, fencing, dispatch and recovery scenarios. Use a disposable local database: tests create and modify schema and data.

## Stop and reset

Stop without deleting data:

```sh
docker compose down
```

Delete the local database volume only when intentionally resetting your development data:

```sh
docker compose down --volumes
```

The reset command is destructive to the local development database. Review before running it.

## Security and operational boundaries

- `.env` is ignored by Git; never commit secrets.
- `.env.example` contains a clearly marked placeholder, not a usable production credential.
- The database is bound to loopback and is not a shared cloud database.
- No provider account, cloud database, paid subscription, hosted secret, or production resource is created.
- Neon remains excluded.
- GitHub Actions already runs PostgreSQL 18 integration tests using an ephemeral service container; that CI environment is separate from this local service.
- A local Docker service is not considered operational or verified until the operator starts it and records the version/readiness and test output.
