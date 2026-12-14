// Gate local canônico do aio-hub: sanidade estrutural (P1/P2 estate) + suítes de teste.
// Uso: npm run verify   (ver docs/operations/verification.md p/ o que NÃO é coberto)
// Endurecido no ciclo de manutenção completa de 2026-12-13: caminhos relativos à raiz
// do repo (não ao cwd), fail-closed se o git falhar, ID interno de ADR == nome do arquivo,
// índice de ADRs completo, links relativos mortos em docs vivas, guarda de TODO/FIXME
// no código do produto e das frases obsoletas de visibilidade ("repositório privado").
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const abs = (rel) => join(ROOT, rel);
const read = (rel) => readFileSync(abs(rel), "utf8");

const failures = [];

// 1) Arquivos estruturais do padrão P1/P0 adaptado a este repo (+ P2 estate).
const required = [
  "README.md",
  "LICENSE",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "CHANGELOG.md",
  ".editorconfig",
  ".nvmrc",
  ".env.example",
  "compose.yaml",
  "docs/README.md",
  "docs/architecture",
  "docs/decisions",
  "docs/security",
  "docs/reports",
  "schemas",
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
  ".github/workflows/verify.yml",
  "db/migrations",
  "scripts/verify.mjs",
];
for (const rel of required) {
  if (!existsSync(abs(rel))) failures.push(`missing: ${rel}`);
}

// 2) .env.example: chaves do produto ativas (linhas não comentadas); P0_DATABASE_URL
//    presente (comentada por padrão — ver env-baseline.md; sem ela os testes PG pulam).
const envExample = existsSync(abs(".env.example")) ? read(".env.example") : "";
const envActiveLines = envExample.split(/\r?\n/).filter((l) => !l.trim().startsWith("#"));
for (const key of ["POSTGRES_USER", "POSTGRES_PASSWORD", "POSTGRES_DB"]) {
  if (!envActiveLines.some((l) => l.startsWith(`${key}=`))) {
    failures.push(`.env.example missing active product key: ${key}`);
  }
}
if (!envExample.includes("P0_DATABASE_URL=")) {
  failures.push(".env.example missing P0_DATABASE_URL (commented is the default)");
}
const gitignoreLines = existsSync(abs(".gitignore")) ? read(".gitignore").split(/\r?\n/) : [];
if (!gitignoreLines.includes(".env")) failures.push(".gitignore missing exact `.env` rule");
for (const pat of [".pgpass", ".ssh/", ".kube/", "*.jwk", "*.p8"]) {
  if (!gitignoreLines.includes(pat)) failures.push(`.gitignore missing credential pattern: ${pat}`);
}

// 2b) Conformidade estate (aio-setup-playbook/aiox/repo-structure-standard.md, P2).
//     LICENSE (MIT) adicionada com aprovação do CEO em 2026-12-13, junto da
//     manutenção da visibilidade PÚBLICA verificada via API. `"private": true`
//     no package.json só bloqueia publicação npm — não muda a visibilidade.
const docsIndex = existsSync(abs("docs/README.md")) ? read("docs/README.md") : "";
for (const needle of ["operations/backlog.md", "operations/verification.md", "SECURITY.md"]) {
  if (!docsIndex.includes(needle)) failures.push(`docs/README.md missing required link: ${needle}`);
}

// Visibilidade declarada deve bater com a realidade verificada (API: PUBLIC em 2026-12-13).
if (existsSync(abs("README.md")) && read("README.md").includes("dedicated, private repository")) {
  failures.push('README.md still claims "dedicated, private repository" (GitHub API visibility is PUBLIC)');
}
if (existsSync(abs("SECURITY.md")) && read("SECURITY.md").includes("Este repositório é privado")) {
  failures.push("SECURITY.md still claims the repository is private (GitHub API visibility is PUBLIC)");
}

// ADRs: nome do arquivo == ID interno do título; índice completo; sem ID duplicado;
// toda menção a arquivo ADR-* em docs/decisions/ aponta para arquivo existente.
try {
  const decisionsDir = abs("docs/decisions");
  const adrFiles = readdirSync(decisionsDir).filter((n) => /^ADR-\d{3}-.*\.md$/.test(n));
  const adrIds = adrFiles.map((n) => n.match(/^ADR-(\d{3})/)[1]);
  for (const id of new Set(adrIds.filter((v, i) => adrIds.indexOf(v) !== i))) {
    failures.push(`duplicate ADR id in docs/decisions: ADR-${id}`);
  }
  const decisionsIndex = read("docs/decisions/README.md");
  for (const name of adrFiles) {
    const id = name.match(/^ADR-(\d{3})/)[1];
    const title = read(join("docs/decisions", name)).split(/\r?\n/, 3).join("\n");
    if (!new RegExp(`# .*ADR-${id}\\b`).test(title)) {
      failures.push(`ADR internal title ID mismatch: ${name} (expected # ... ADR-${id})`);
    }
    if (!decisionsIndex.includes(name)) {
      failures.push(`docs/decisions/README.md missing ADR index entry: ${name}`);
    }
  }
  for (const name of readdirSync(decisionsDir).filter((n) => n.endsWith(".md"))) {
    const text = read(join("docs/decisions", name));
    for (const m of text.matchAll(/ADR-\d{3}-[\w-]+\.md/g)) {
      if (!existsSync(join(decisionsDir, m[0]))) {
        failures.push(`dead ADR file reference in docs/decisions/${name}: ${m[0]}`);
      }
    }
  }
} catch (err) {
  failures.push(`ADR scan failed: ${err.message}`);
}

// .env nunca rastreado — fail-closed: se o git não responder, o gate falha.
try {
  const tracked = spawnSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" });
  if (tracked.error || tracked.status !== 0) {
    failures.push(`git ls-files failed (fail-closed): ${tracked.error?.message || `exit ${tracked.status}`}`);
  } else if (tracked.stdout.split(/\r?\n/).includes(".env")) {
    failures.push(".env is tracked by git");
  }
} catch (err) {
  failures.push(`git ls-files failed (fail-closed): ${err.message}`);
}

// Mojibake/U+FFFD em docs vivas (raiz + docs/ inteiro; árvore verificada limpa em 2026-12-13).
const livingDocs = [
  "README.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "CHANGELOG.md",
  "docs/README.md",
  "docs/operations/backlog.md",
  "docs/operations/verification.md",
  "docs/operations/env-baseline.md",
  "docs/operations/aiox-runtime.md",
];
function walkMd(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walkMd(full));
    else if (entry.endsWith(".md")) out.push(full);
  }
  return out;
}
const mojibakeTargets = [...livingDocs.map(abs)];
try {
  mojibakeTargets.push(...walkMd(abs("docs")));
} catch (err) {
  failures.push(`docs walk failed: ${err.message}`);
}
for (const full of new Set(mojibakeTargets)) {
  if (existsSync(full) && readFileSync(full, "utf8").includes("\uFFFD")) {
    failures.push(`mojibake/U+FFFD in living doc: ${relative(ROOT, full)}`);
  }
}

// Links relativos mortos ([texto](alvo)) nas docs vivas.
for (const rel of livingDocs.concat([
  "docs/decisions/README.md",
  "docs/architecture/README.md",
  "docs/architecture/coordination-and-dispatch.md",
])) {
  if (!existsSync(abs(rel))) continue;
  const dir = dirname(abs(rel));
  for (const m of read(rel).matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = m[1];
    if (/^(https?:|mailto:|#)/.test(target)) continue;
    const clean = target.split("#")[0];
    if (clean && !existsSync(join(dir, clean))) {
      failures.push(`dead relative link in ${rel}: ${target}`);
    }
  }
}

// TODO/FIXME no código do produto (src/api/tests/scripts) — zero hoje; guarda anti-acúmulo.
// (scripts/verify.mjs se exclui: contém os padrões da própria guarda.)
try {
  const productDirs = ["src", "api", "tests", "scripts"];
  const guardSelf = abs("scripts/verify.mjs");
  const walkCode = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walkCode(full);
      else if (/\.(mjs|js|json)$/.test(entry) && full !== guardSelf) {
        if (/\b(TODO|FIXME)\b/.test(readFileSync(full, "utf8"))) {
          failures.push(`TODO/FIXME in product code: ${relative(ROOT, full)}`);
        }
      }
    }
  };
  for (const d of productDirs) walkCode(abs(d));
} catch (err) {
  failures.push(`TODO/FIXME scan failed: ${err.message}`);
}

// 3) Suítes (equivalente a test:p0 + test:runtime + test:orchestrator).
//    Integração PG real pula sem P0_DATABASE_URL — ver verification.md.
if (failures.length === 0) {
  try {
    const suites = ["tests/p0", "tests/runtime", "tests/orchestrator"];
    const files = suites.flatMap((dir) =>
      readdirSync(abs(dir))
        .filter((name) => name.endsWith(".test.mjs"))
        .sort()
        .map((name) => join(dir, name)),
    );
    if (files.length === 0) {
      failures.push("test discovery found no *.test.mjs files (suite dir empty or renamed?)");
    } else {
      // --test-concurrency=1: arquivos de integração PG compartilham um único banco
      // (singleton coordination_control); execução paralela entre arquivos disputa
      // estado global e produz falhas de epoch/fencing não determinísticas (flake
      // SEC-REV/PG18 observado em CI em 2026-12-13).
      const run = spawnSync(process.execPath, ["--test", "--test-concurrency=1", ...files], { cwd: ROOT, stdio: "inherit" });
      if (run.status !== 0) failures.push(`test suites failed (exit ${run.status})`);
    }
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
