# Tests and fixtures

Test code, synthetic fixtures, and validation reports belong here when their scope and environment are explicit.

Do not use production data or secrets. Each test report must state the commit, test suite, environment, command, timestamp, result, limitations, and evidence location. Suites run via `npm test` / `npm run verify` (see `../docs/operations/verification.md`); PostgreSQL integration tests skip when `P0_DATABASE_URL` is not configured, so a green run without it does not mean the integration was exercised.