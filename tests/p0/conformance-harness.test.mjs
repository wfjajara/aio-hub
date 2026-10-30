import test from "node:test";
import assert from "node:assert/strict";
import {
  CONFORMANCE_SCENARIOS, REQUIRED_RUN_METADATA, validateConformanceRun,
  assertNoAutomaticClosure
} from "../../src/p0/conformance-harness.mjs";

const metadata = Object.fromEntries(REQUIRED_RUN_METADATA.map((key) => [key, `evidence:${key}`]));
const passResults = CONFORMANCE_SCENARIOS.map(({ id }) => ({
  id, status: "PASS", assertionSummary: `Scenario ${id} passed in fixture test`,
  evidenceReference: `fixture://${id}`
}));

test("registry contains all 22 uniquely identified AC scenarios", () => {
  assert.equal(CONFORMANCE_SCENARIOS.length, 22);
  assert.equal(new Set(CONFORMANCE_SCENARIOS.map((s) => s.id)).size, 22);
  assert.equal(CONFORMANCE_SCENARIOS[0].id, "AC-01");
  assert.equal(CONFORMANCE_SCENARIOS[21].id, "AC-22");
});

test("requires run provenance and build/runtime metadata", () => {
  assert.throws(() => validateConformanceRun({ results: [] }), /CONFORMANCE_METADATA_MISSING/);
  const incomplete = { ...metadata }; delete incomplete.adapterBuildHash;
  assert.throws(() => validateConformanceRun({ metadata: incomplete, results: [] }), /adapterBuildHash/);
});

test("reports absent scenarios as NOT_RUN and blocks conformance", () => {
  const report = validateConformanceRun({ metadata, results: [] });
  assert.equal(report.status, "NON_CONFORMANT_OR_INCOMPLETE");
  assert.equal(report.counts.notRun, 22);
  assert.equal(report.closureEligible, false);
});

test("rejects unknown, duplicate and invalid scenario results", () => {
  assert.throws(() => validateConformanceRun({ metadata, results: [{ id: "AC-99", status: "PASS", assertionSummary: "x", evidenceReference: "x" }] }), /UNKNOWN_SCENARIO/);
  assert.throws(() => validateConformanceRun({ metadata, results: [passResults[0], passResults[0]] }), /DUPLICATE_SCENARIO/);
  assert.throws(() => validateConformanceRun({ metadata, results: [{ id: "AC-01", status: "MAYBE", assertionSummary: "x" }] }), /INVALID_STATUS/);
});

test("PASS requires explicit assertion summary and evidence reference", () => {
  assert.throws(() => validateConformanceRun({ metadata, results: [{ id: "AC-01", status: "PASS", assertionSummary: "passed" }] }), /PASS_EVIDENCE_REQUIRED/);
});

test("evaluates a fully reported fixture set but never closes blockers automatically", () => {
  const report = validateConformanceRun({ metadata, results: passResults });
  assert.equal(report.status, "ALL_SCENARIOS_REPORTED_PASS");
  assert.equal(report.counts.passed, 22);
  assert.equal(report.closureEligible, false);
  const gates = assertNoAutomaticClosure(report);
  assert.match(gates.aud9_01, /^OPEN_P0/);
  assert.match(gates.aud9_02, /^OPEN_P0/);
});

test("FAIL, INCONCLUSIVE and NOT_RUN remain non-conformant", () => {
  const mixed = passResults.map((r, i) => i === 0 ? { ...r, status: "FAIL" } : i === 1 ? { ...r, status: "INCONCLUSIVE" } : r);
  const report = validateConformanceRun({ metadata, results: mixed });
  assert.equal(report.status, "NON_CONFORMANT_OR_INCOMPLETE");
  assert.equal(report.counts.failed, 1);
  assert.equal(report.counts.inconclusive, 1);
});
