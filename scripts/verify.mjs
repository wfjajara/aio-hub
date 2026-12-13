// Gate local canônico do aio-hub: sanidade estrutural (P1) + suítes de teste.
// Uso: npm run verify   (ver docs/operations/verification.md p/ o que NÃO é coberto)
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const failures = [];

// 1) Arquivos estruturais do padrão P1/P0 adaptado a este repo.
const required = [
  "README.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "CHANGELOG.md",
  ".editorconfig",
  ".nvmrc",
  "compose.yaml",
  "docs/README.md",
  "docs/operations/backlog.md",
  "docs/operations/verification.md",
  "docs/operations/env-baseline.md",
  "docs/operations/aiox-runtime.md",
  ".gitignore",
  ".gitattributes",
  ".github/CODEOWNERS",
  ".github/dependabot.yml",
  ".github/workflows/orchestrator-acceptance.yml",
  ".github/workflows/p0-contract-tests.yml",
  ".github/workflows/postgres18-integration.yml",
  ".github/workflows/runtime-tests.yml",
  ".github/workflows/sec-rev-001-generation.yml",
  "db/migrations",
  "scripts/verify.mjs",
];
for (const rel of required) {
  if (!existsSync(rel)) failures.push(`missing: ${rel}`);
}

// 2) .env.example precisa declarar as variáveis do produto e o .gitignore proteger .env.
const envExample = existsSync(".env.example") ? readFileSync(".env.example", "utf8") : "";
for (const key of ["POSTGRES_USER", "POSTGRES_PASSWORD", "POSTGRES_DB", "P0_DATABASE_URL"]) {
  if (!envExample.includes(key)) failures.push(`.env.example missing product key: ${key}`);
}
const gitignore = existsSync(".gitignore") ? readFileSync(".gitignore", "utf8") : "";
if (!gitignore.split(/\r?\n/).includes(".env")) failures.push(".gitignore missing exact `.env` rule");

// 3) Suítes (equivalente a test:p0 + test:runtime + test:orchestrator).
//    Integração PG real pula sem P0_DATABASE_URL — ver verification.md.
if (failures.length === 0) {
  try {
    const suites = ["tests/p0", "tests/runtime", "tests/orchestrator"];
    const files = suites.flatMap((dir) =>
      readdirSync(dir)
        .filter((name) => name.endsWith(".test.mjs"))
        .sort()
        .map((name) => join(dir, name)),
    );
    const run = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" });
    if (run.status !== 0) failures.push(`test suites failed (exit ${run.status})`);
  } catch (err) {
    failures.push(`test suite discovery failed: ${err.message}`);
  }
}

if (failures.length > 0) {
  console.error(`\nVERIFY FAIL (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("\nVERIFY PASS: structure OK, test suites OK.");
