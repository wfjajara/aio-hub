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
test("a callback that merely echoes the expected digest is never trusted",async()=>{
  const report=validateConformanceRun({...runBase,results:[passResults[0]]});
  const echoed=await verifyEvidenceAuthenticity(report,async ({expectedSha256})=>({verified:true,sha256:expectedSha256}));
  assert.equal(echoed.results[0].evidenceAuthenticity,"NOT_VERIFIED");
});
test("unavailable evidence source and verifier errors remain NOT_VERIFIED",async()=>{
  const report=validateConformanceRun({...runBase,results:[passResults[0]]});
  const unavailable=await verifyEvidenceAuthenticity(report,async ()=>({sourceStatus:"UNAVAILABLE"}));
  assert.equal(unavailable.results[0].evidenceAuthenticity,"NOT_VERIFIED");
  const errored=await verifyEvidenceAuthenticity(report,async ()=>{throw new Error("source unavailable");});
  assert.equal(errored.results[0].verificationReason,"VERIFIER_UNAVAILABLE");
});
test("source identity, digest and run bindings must match before attestation",async()=>{
  const report=validateConformanceRun({...runBase,results:[passResults[0]]});
  const base={schemaVersion:"aio.evidence.verifier-attestation/v1",sourceStatus:"AVAILABLE",
    authoritativeSourceId:"evidence-store-prod",reference:"fixture://AC-01",runId:report.runId,
    commitSha:report.commitSha,scenarioId:"AC-01",expectedSha256:"d".repeat(64),
    recomputedSha256:"d".repeat(64),verifierId:"verifier-service",signatureReference:"sig://proof",
    signatureStatus:"PRESENT_NOT_CRYPTOGRAPHICALLY_VERIFIED"};
  const validShape=await verifyEvidenceAuthenticity(report,async ()=>base);
  assert.equal(validShape.results[0].evidenceAuthenticity,"VERIFIER_ATTESTED");
  const wrongSource=await verifyEvidenceAuthenticity(report,async ()=>({...base,authoritativeSourceId:""}));
  assert.equal(wrongSource.results[0].evidenceAuthenticity,"NOT_VERIFIED");
  const wrongDigest=await verifyEvidenceAuthenticity(report,async ()=>({...base,recomputedSha256:"e".repeat(64)}));
  assert.equal(wrongDigest.results[0].evidenceAuthenticity,"NOT_VERIFIED");
  const wrongIdentity=await verifyEvidenceAuthenticity(report,async ()=>({...base,verifierId:""}));
  assert.equal(wrongIdentity.results[0].evidenceAuthenticity,"NOT_VERIFIED");
  const noSignature=await verifyEvidenceAuthenticity(report,async ()=>({...base,signatureReference:""}));
  assert.equal(noSignature.results[0].evidenceAuthenticity,"NOT_VERIFIED");
  const wrongBinding=await verifyEvidenceAuthenticity(report,async ()=>({...base,scenarioId:"AC-02"}));
  assert.equal(wrongBinding.results[0].evidenceAuthenticity,"NOT_VERIFIED");
  assert.notEqual(validShape.results[0].evidenceAuthenticity,"VERIFIED");
});
test("reviewer identity separation and attestation are declarations, not verified independence",()=>{
  const report=validateConformanceRun({...runBase,results:[]});
  assert.equal(report.reviewer.independenceStatus,"INDEPENDENCE_DECLARED_NOT_VERIFIED");
  assert.equal(report.reviewer.reviewerId,"auditor-2");
});
test("same reviewer/implementer and missing or false independence attestation fail closed",()=>{
  const same={...metadata,independentReviewer:{...metadata.independentReviewer,implementerId:"auditor-2"}};
  assert.throws(()=>validateConformanceRun({...runBase,metadata:same,results:[]}),/REVIEWER_NOT_INDEPENDENT/);
  for (const attestation of [undefined,false]) {
    const reviewer={...metadata.independentReviewer};
    if (attestation===undefined) delete reviewer.independenceAttestation;
    else reviewer.independenceAttestation=attestation;
    assert.throws(()=>validateConformanceRun({...runBase,metadata:{...metadata,independentReviewer:reviewer},results:[]}),/ATTESTATION_REQUIRED/);
  }
});
test("FAIL and INCONCLUSIVE are never counted as conformance",()=>{
  const mixed=[{...passResults[0],status:"FAIL",reason:"assertion mismatch",diagnosticReference:"fixture://diag",evidenceSha256:"d".repeat(64)},
    {...passResults[1],status:"INCONCLUSIVE",reason:"insufficient observation",diagnosticReference:"fixture://diag"}];
  const report=validateConformanceRun({...runBase,results:mixed});
  assert.equal(report.status,"NON_CONFORMANT_OR_INCOMPLETE");
  assert.equal(report.counts.failed,1); assert.equal(report.counts.inconclusive,1);
});

test("verifier rejects malformed report envelope before invoking callback",async()=>{
  const valid=validateConformanceRun({...runBase,results:[passResults[0]]});
  const invalidCases=[
    [{...valid,schemaVersion:"wrong"},/SCHEMA_VERSION/],
    [{...valid,runId:"bad"},/RUN_ID/],
    [{...valid,commitSha:"bad"},/COMMIT_SHA/],
    [{...valid,results:"not-an-array"},/RESULTS/],
    [{...valid,results:[{...valid.results[0],id:"AC-99"}]},/SCENARIO_ID/],
    [{...valid,results:[{...valid.results[0],evidenceReference:""}]},/EVIDENCE_REFERENCE/],
    [{...valid,results:[{...valid.results[0],evidenceSha256:"bad"}]},/EVIDENCE_SHA256/],
    [{...valid,metadata:{...valid.metadata,sourceCommitSha:"f".repeat(40)}},/METADATA_COMMIT_BINDING/],
    [{...valid,branch:""},/RUN_CONTEXT/],
    [{...valid,results:[{...valid.results[0],status:"INVALID"}]},/RESULT_SHAPE/],
    [{...valid,results:[{...valid.results[0],assertionSummary:""}]},/RESULT_SHAPE/]
  ];
  for (const [malformed,pattern] of invalidCases) {
    let calls=0;
    await assert.rejects(()=>verifyEvidenceAuthenticity(malformed,async()=>{calls++;return {}; }),pattern);
    assert.equal(calls,0,"verifier must not be called for an invalid envelope");
  }
});
test("verifier preserves fail-closed labels and non-closure after envelope validation",async()=>{
  const report=validateConformanceRun({...runBase,results:[passResults[0]]});
  const checked=await verifyEvidenceAuthenticity(report,async()=>({verified:true}));
  assert.equal(checked.results[0].evidenceAuthenticity,"NOT_VERIFIED");
  assert.equal(checked.closureEligible,false);
  assert.notEqual(checked.results[0].evidenceAuthenticity,"VERIFIED");
});
