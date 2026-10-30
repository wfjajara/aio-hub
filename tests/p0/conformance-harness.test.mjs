import test from "node:test";
import assert from "node:assert/strict";
import {
  CONFORMANCE_SCENARIOS, CONFORMANCE_EVIDENCE_SCHEMA, REQUIRED_RUN_METADATA,
  validateConformanceRun, verifyEvidenceAuthenticity, assertNoAutomaticClosure
} from "../../src/p0/conformance-harness.mjs";

const commitSha = "a".repeat(40);
const metadata = {
  engine:"PostgreSQL candidate fixture (not selected)",engineVersion:"fixture-1",
  schemaMigrationHash:"b".repeat(64),adapterBuildHash:"c".repeat(64),
  destinationContractVersion:"1.0.0",testDataReference:"fixture://data",
  concurrencySchedule:"fixture://schedule",logsReference:"fixture://logs",
  readbackReference:"fixture://readback",sourceCommitSha:commitSha,
  independentReviewer:{reviewerId:"auditor-2",implementerId:"engineer-1",role:"independent-auditor",independenceAttestation:true}
};
const runBase = {schemaVersion:CONFORMANCE_EVIDENCE_SCHEMA,runId:"123e4567-e89b-42d3-a456-426614174000",
  commitSha,branch:"feat/p0-blocker-resolution-isolated-001",environment:"isolated-test",
  adapterVersion:"fixture-adapter-1",metadata};
const passResults = CONFORMANCE_SCENARIOS.map(({id})=>({id,status:"PASS",
  assertionSummary:`Scenario ${id} passed in fixture test`,evidenceReference:`fixture://${id}`,evidenceSha256:"d".repeat(64)}));

test("registry contains all 22 unique AC scenarios",()=>{
  assert.equal(CONFORMANCE_SCENARIOS.length,22);
  assert.equal(new Set(CONFORMANCE_SCENARIOS.map(s=>s.id)).size,22);
});
test("requires versioned run identity and provenance",()=>{
  assert.throws(()=>validateConformanceRun({metadata,results:[]}),/SCHEMA_VERSION/);
  assert.throws(()=>validateConformanceRun({...runBase,runId:"bad",results:[]}),/RUN_ID_INVALID/);
  assert.throws(()=>validateConformanceRun({...runBase,commitSha:"bad",results:[]}),/COMMIT_SHA_INVALID/);
  assert.throws(()=>validateConformanceRun({...runBase,metadata:{...metadata,sourceCommitSha:"f".repeat(40)},results:[]}),/COMMIT_BINDING_MISMATCH/);
});
test("validates typed hashes and reviewer separation",()=>{
  assert.throws(()=>validateConformanceRun({...runBase,metadata:{...metadata,adapterBuildHash:"not-a-hash"},results:[]}),/SHA256_REQUIRED/);
  const samePerson={...metadata,independentReviewer:{...metadata.independentReviewer,implementerId:"auditor-2"}};
  assert.throws(()=>validateConformanceRun({...runBase,metadata:samePerson,results:[]}),/REVIEWER_NOT_INDEPENDENT/);
  const noAttestation={...metadata,independentReviewer:{...metadata.independentReviewer,independenceAttestation:false}};
  assert.throws(()=>validateConformanceRun({...runBase,metadata:noAttestation,results:[]}),/ATTESTATION_REQUIRED/);
});
test("missing results become NOT_RUN with explicit machine reason",()=>{
  const report=validateConformanceRun({...runBase,results:[]});
  assert.equal(report.counts.notRun,22);
  assert.equal(report.results[0].reason,"RESULT_NOT_SUBMITTED");
  assert.equal(report.closureEligible,false);
});
test("requires reasons for NOT_RUN, FAIL and INCONCLUSIVE",()=>{
  for (const status of ["NOT_RUN","FAIL","INCONCLUSIVE"]) {
    const result={id:"AC-01",status,assertionSummary:"scenario did not pass"};
    assert.throws(()=>validateConformanceRun({...runBase,results:[result]}),/REASON_REQUIRED/);
  }
});
test("requires evidence hash for reported outcomes and diagnostics for failures",()=>{
  assert.throws(()=>validateConformanceRun({...runBase,results:[{id:"AC-01",status:"PASS",assertionSummary:"passed",evidenceReference:"fixture://x"}]}),/EVIDENCE_HASH_REQUIRED/);
  assert.throws(()=>validateConformanceRun({...runBase,results:[{id:"AC-01",status:"FAIL",assertionSummary:"failed",reason:"assertion failed",evidenceReference:"fixture://x",evidenceSha256:"d".repeat(64)}]}),/DIAGNOSTIC_REFERENCE_REQUIRED/);
});
test("rejects unknown, duplicate and invalid scenario results",()=>{
  assert.throws(()=>validateConformanceRun({...runBase,results:[{id:"AC-99",status:"PASS"}]}),/UNKNOWN_SCENARIO/);
  assert.throws(()=>validateConformanceRun({...runBase,results:[passResults[0],passResults[0]]}),/DUPLICATE_SCENARIO/);
  assert.throws(()=>validateConformanceRun({...runBase,results:[{id:"AC-01",status:"MAYBE",assertionSummary:"x"}]}),/INVALID_STATUS/);
});
test("reports all fixture PASS claims but never closes blockers",()=>{
  const report=validateConformanceRun({...runBase,results:passResults});
  assert.equal(report.status,"ALL_SCENARIOS_REPORTED_PASS");
  assert.equal(report.counts.passed,22);
  assert.equal(report.closureEligible,false);
  const gates=assertNoAutomaticClosure(report);
  assert.match(gates.aud9_01,/^OPEN_P0/); assert.match(gates.aud9_02,/^OPEN_P0/);
});
test("evidence stays NOT_VERIFIED without a verifier",async()=>{
  const report=validateConformanceRun({...runBase,results:[passResults[0]]});
  const checked=await verifyEvidenceAuthenticity(report);
  assert.equal(checked.results[0].evidenceAuthenticity,"NOT_VERIFIED");
});
test("evidence verifier must return matching digest to mark VERIFIED",async()=>{
  const report=validateConformanceRun({...runBase,results:[passResults[0]]});
  const accepted=await verifyEvidenceAuthenticity(report,async ({expectedSha256})=>({verified:true,sha256:expectedSha256}));
  assert.equal(accepted.results[0].evidenceAuthenticity,"VERIFIED");
  const rejected=await verifyEvidenceAuthenticity(report,async ()=>({verified:true,sha256:"e".repeat(64)}));
  assert.equal(rejected.results[0].evidenceAuthenticity,"REJECTED");
});
test("FAIL and INCONCLUSIVE are never counted as conformance",()=>{
  const mixed=[{...passResults[0],status:"FAIL",reason:"assertion mismatch",diagnosticReference:"fixture://diag",evidenceSha256:"d".repeat(64)},
    {...passResults[1],status:"INCONCLUSIVE",reason:"insufficient observation",diagnosticReference:"fixture://diag"}];
  const report=validateConformanceRun({...runBase,results:mixed});
  assert.equal(report.status,"NON_CONFORMANT_OR_INCOMPLETE");
  assert.equal(report.counts.failed,1); assert.equal(report.counts.inconclusive,1);
});
