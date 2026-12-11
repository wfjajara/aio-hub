/**
 * Versioned, fail-closed conformance evidence envelope.
 * This module validates claims; it does not prove infrastructure behavior.
 */
export const CONFORMANCE_EVIDENCE_SCHEMA = "aio.conformance.evidence/v1";
export const CONFORMANCE_SCENARIOS = Object.freeze([
  ["AC-01","Concurrent reservations for one resource","AUD9-01"],
  ["AC-02","Concurrent reservations for different resources","AUD9-01"],
  ["AC-03","Expired lease takeover issues a strictly higher fencing token","AUD9-01"],
  ["AC-04","Stale worker effect is rejected at destination boundary","AUD9-01"],
  ["AC-05","Stale worker races takeover at commit boundary","AUD9-01"],
  ["AC-06","Crash before transaction commit leaves no partial acceptance","AUD9-01"],
  ["AC-07","Crash after commit permits authoritative acceptance/outbox readback","AUD9-01"],
  ["AC-08","Duplicate command with same intent creates one logical intent","AUD9-02"],
  ["AC-09","Idempotency key reused with changed intent is rejected","AUD9-02"],
  ["AC-10","Worker crash before dispatch permits safe durable reclaim","AUD9-01"],
  ["AC-11","Worker crash after dispatch requires reconciliation before retry","AUD9-01"],
  ["AC-12","Committed destination effect with lost response is confirmed by readback","AUD9-02"],
  ["AC-13","Authoritative no-effect proof permits guarded new attempt","AUD9-02"],
  ["AC-14","Timeout or transport error without proof remains unknown","AUD9-02"],
  ["AC-15","Partial effect blocks blind retry and enters repair path","AUD9-02"],
  ["AC-16","Conflicting authoritative readbacks block automatic retry","AUD9-02"],
  ["AC-17","Readback inside consistency window remains unknown","AUD9-02"],
  ["AC-18","Restart preserves claim, dispatch and attempt history","AUD9-01"],
  ["AC-19","Restore/failover/clock skew preserve fencing monotonicity","AUD9-01"],
  ["AC-20","Tenant boundary and authorization mismatch are rejected and audited","AUD9-02"],
  ["AC-21","Replayed or substituted evidence is rejected","AUD9-02"],
  ["AC-22","Repeated retry/reconciliation creates no duplicate logical effect","AUD9-02"]
].map(([id,description,blocker])=>Object.freeze({id,description,blocker})));

export const REQUIRED_RUN_METADATA = Object.freeze([
  "engine","engineVersion","schemaMigrationHash","adapterBuildHash",
  "destinationContractVersion","testDataReference","concurrencySchedule",
  "logsReference","readbackReference","independentReviewer"
]);
const STATUSES = new Set(["PASS","FAIL","INCONCLUSIVE","NOT_RUN"]);
const SHA256 = /^[a-f0-9]{64}$/i;
const COMMIT = /^[a-f0-9]{40}$/i;
const nonblank = v => typeof v === "string" && v.trim().length > 0;
const missing = (v, fields) => fields.filter(k => v?.[k] === undefined || v?.[k] === null || v?.[k] === "");

function requireText(value, code) {
  if (!nonblank(value)) throw new TypeError(code);
}
function validateMetadata(metadata, commitSha) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    throw new TypeError("CONFORMANCE_METADATA_OBJECT_REQUIRED");
  }
  const absent = missing(metadata, REQUIRED_RUN_METADATA);
  if (absent.length) throw new TypeError(`CONFORMANCE_METADATA_MISSING:${absent.join(",")}`);
  for (const field of ["engine","engineVersion","destinationContractVersion","testDataReference","concurrencySchedule","logsReference","readbackReference"]) {
    requireText(metadata[field], `CONFORMANCE_METADATA_INVALID:${field}`);
  }
  for (const field of ["schemaMigrationHash","adapterBuildHash"]) {
    if (!nonblank(metadata[field]) || !SHA256.test(metadata[field])) {
      throw new TypeError(`CONFORMANCE_METADATA_SHA256_REQUIRED:${field}`);
    }
  }
  if (metadata.sourceCommitSha !== commitSha) throw new TypeError("CONFORMANCE_METADATA_COMMIT_BINDING_MISMATCH");
  const reviewer = metadata.independentReviewer;
  if (!reviewer || typeof reviewer !== "object" || Array.isArray(reviewer)) {
    throw new TypeError("CONFORMANCE_REVIEWER_OBJECT_REQUIRED");
  }
  for (const field of ["reviewerId","implementerId","role"]) requireText(reviewer[field], `CONFORMANCE_REVIEWER_FIELD_REQUIRED:${field}`);
  if (reviewer.reviewerId === reviewer.implementerId) throw new TypeError("CONFORMANCE_REVIEWER_NOT_INDEPENDENT");
  if (reviewer.independenceAttestation !== true) throw new TypeError("CONFORMANCE_REVIEWER_ATTESTATION_REQUIRED");
  return reviewer;
}

export function validateConformanceRun(run) {
  if (!run || typeof run !== "object" || Array.isArray(run)) throw new TypeError("CONFORMANCE_RUN_OBJECT_REQUIRED");
  if (run.schemaVersion !== CONFORMANCE_EVIDENCE_SCHEMA) throw new TypeError("CONFORMANCE_SCHEMA_VERSION_UNSUPPORTED");
  requireText(run.runId, "CONFORMANCE_RUN_ID_REQUIRED");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(run.runId)) throw new TypeError("CONFORMANCE_RUN_ID_INVALID");
  if (!COMMIT.test(run.commitSha ?? "")) throw new TypeError("CONFORMANCE_COMMIT_SHA_INVALID");
  requireText(run.branch, "CONFORMANCE_BRANCH_REQUIRED");
  requireText(run.environment, "CONFORMANCE_ENVIRONMENT_REQUIRED");
  requireText(run.adapterVersion, "CONFORMANCE_ADAPTER_VERSION_REQUIRED");
  const reviewer = validateMetadata(run.metadata, run.commitSha);
  if (!Array.isArray(run.results)) throw new TypeError("CONFORMANCE_RESULTS_ARRAY_REQUIRED");

  const byId = new Map();
  for (const result of run.results) {
    if (!result || typeof result !== "object" || !CONFORMANCE_SCENARIOS.some(s=>s.id===result.id)) throw new TypeError("CONFORMANCE_UNKNOWN_SCENARIO");
    if (byId.has(result.id)) throw new TypeError(`CONFORMANCE_DUPLICATE_SCENARIO:${result.id}`);
    if (!STATUSES.has(result.status)) throw new TypeError(`CONFORMANCE_INVALID_STATUS:${result.id}`);
    if (!nonblank(result.assertionSummary)) throw new TypeError(`CONFORMANCE_ASSERTION_SUMMARY_REQUIRED:${result.id}`);
    if (["FAIL","INCONCLUSIVE","NOT_RUN"].includes(result.status) && !nonblank(result.reason)) {
      throw new TypeError(`CONFORMANCE_REASON_REQUIRED:${result.id}:${result.status}`);
    }
    if (["PASS","FAIL","INCONCLUSIVE"].includes(result.status) && !nonblank(result.evidenceReference)) {
      throw new TypeError(`CONFORMANCE_EVIDENCE_REFERENCE_REQUIRED:${result.id}`);
    }
    if (["PASS","FAIL","INCONCLUSIVE"].includes(result.status) && !SHA256.test(result.evidenceSha256 ?? "")) {
      throw new TypeError(`CONFORMANCE_EVIDENCE_HASH_REQUIRED:${result.id}`);
    }
    if (["FAIL","INCONCLUSIVE"].includes(result.status) && !nonblank(result.diagnosticReference)) {
      throw new TypeError(`CONFORMANCE_DIAGNOSTIC_REFERENCE_REQUIRED:${result.id}`);
    }
    byId.set(result.id,result);
  }
  const evaluated = CONFORMANCE_SCENARIOS.map(s => {
    const r = byId.get(s.id);
    return Object.freeze({...s,status:r?.status??"NOT_RUN",
      assertionSummary:r?.assertionSummary??"No result submitted",
      reason:r?.reason??(r ? null : "RESULT_NOT_SUBMITTED"),
      evidenceReference:r?.evidenceReference??null,evidenceSha256:r?.evidenceSha256??null,
      diagnosticReference:r?.diagnosticReference??null,evidenceAuthenticity:"NOT_VERIFIED"});
  });
  const counts = Object.freeze({
    total:22,passed:evaluated.filter(r=>r.status==="PASS").length,
    failed:evaluated.filter(r=>r.status==="FAIL").length,
    inconclusive:evaluated.filter(r=>r.status==="INCONCLUSIVE").length,
    notRun:evaluated.filter(r=>r.status==="NOT_RUN").length
  });
  return Object.freeze({
    schemaVersion:CONFORMANCE_EVIDENCE_SCHEMA,runId:run.runId,commitSha:run.commitSha,
    branch:run.branch,environment:run.environment,adapterVersion:run.adapterVersion,
    status:counts.passed===22?"ALL_SCENARIOS_REPORTED_PASS":"NON_CONFORMANT_OR_INCOMPLETE",
    closureEligible:false,counts,
    blockerCounts:Object.freeze({
      AUD9_01:evaluated.filter(r=>r.blocker==="AUD9-01"&&r.status!=="PASS").length,
      AUD9_02:evaluated.filter(r=>r.blocker==="AUD9-02"&&r.status!=="PASS").length
    }),results:Object.freeze(evaluated),
    reviewer:Object.freeze({...reviewer,independenceStatus:"INDEPENDENCE_DECLARED_NOT_VERIFIED"}),metadata:Object.freeze({...run.metadata})
  });
}

/**
 * A callback response is only an attestation. This harness has no configured
 * trust store, signature verifier, or authoritative evidence-store client, so
 * it MUST NOT emit VERIFIED. Even a complete, correctly bound response remains
 * VERIFIER_ATTESTED until an independently reviewed trust service is deployed.
 */
function validateVerifierReportEnvelope(report) {
  if (!report || typeof report !== "object" || Array.isArray(report)) {
    throw new TypeError("CONFORMANCE_REPORT_INVALID:OBJECT_REQUIRED");
  }
  if (report.schemaVersion !== CONFORMANCE_EVIDENCE_SCHEMA) {
    throw new TypeError("CONFORMANCE_REPORT_INVALID:SCHEMA_VERSION");
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(report.runId ?? "")) {
    throw new TypeError("CONFORMANCE_REPORT_INVALID:RUN_ID");
  }
  if (!COMMIT.test(report.commitSha ?? "")) {
    throw new TypeError("CONFORMANCE_REPORT_INVALID:COMMIT_SHA");
  }
  if (!nonblank(report.branch) || !nonblank(report.environment) || !nonblank(report.adapterVersion)) {
    throw new TypeError("CONFORMANCE_REPORT_INVALID:RUN_CONTEXT");
  }
  if (!report.metadata || typeof report.metadata !== "object" || Array.isArray(report.metadata)
      || report.metadata.sourceCommitSha !== report.commitSha) {
    throw new TypeError("CONFORMANCE_REPORT_INVALID:METADATA_COMMIT_BINDING");
  }
  if (!Array.isArray(report.results)) {
    throw new TypeError("CONFORMANCE_REPORT_INVALID:RESULTS");
  }
  const known = new Set(CONFORMANCE_SCENARIOS.map(s => s.id));
  const seen = new Set();
  for (const item of report.results) {
    if (!item || typeof item !== "object" || Array.isArray(item) || !known.has(item.id)) {
      throw new TypeError("CONFORMANCE_REPORT_INVALID:SCENARIO_ID");
    }
    if (seen.has(item.id)) throw new TypeError("CONFORMANCE_REPORT_INVALID:DUPLICATE_SCENARIO");
    seen.add(item.id);
    if (!STATUSES.has(item.status) || !nonblank(item.assertionSummary)) {
      throw new TypeError("CONFORMANCE_REPORT_INVALID:RESULT_SHAPE");
    }
    if (item.evidenceReference !== null && item.evidenceReference !== undefined) {
      if (!nonblank(item.evidenceReference)) {
        throw new TypeError("CONFORMANCE_REPORT_INVALID:EVIDENCE_REFERENCE");
      }
      if (!SHA256.test(item.evidenceSha256 ?? "")) {
        throw new TypeError("CONFORMANCE_REPORT_INVALID:EVIDENCE_SHA256");
      }
    } else if (item.evidenceSha256 !== null && item.evidenceSha256 !== undefined) {
      throw new TypeError("CONFORMANCE_REPORT_INVALID:EVIDENCE_BINDING");
    }
  }
}

export async function verifyEvidenceAuthenticity(report, verifier) {
  // Validate the complete caller-provided envelope before invoking any verifier.
  // This is structural validation, not proof that the object originated from
  // validateConformanceRun or that its evidence source is authentic.
  validateVerifierReportEnvelope(report);
  const results = [];
  for (const item of report.results) {
    if (!item.evidenceReference) { results.push(item); continue; }
    if (typeof verifier !== "function") {
      results.push(Object.freeze({...item,evidenceAuthenticity:"NOT_VERIFIED"}));
      continue;
    }
    let verdict;
    try {
      verdict = await verifier({
        reference:item.evidenceReference, expectedSha256:item.evidenceSha256,
        runId:report.runId, commitSha:report.commitSha, scenarioId:item.id
      });
    } catch {
      results.push(Object.freeze({...item,evidenceAuthenticity:"NOT_VERIFIED",verificationReason:"VERIFIER_UNAVAILABLE"}));
      continue;
    }
    const bound = verdict?.schemaVersion === "aio.evidence.verifier-attestation/v1"
      && verdict?.sourceStatus === "AVAILABLE"
      && nonblank(verdict?.authoritativeSourceId)
      && verdict?.reference === item.evidenceReference
      && verdict?.runId === report.runId
      && verdict?.commitSha === report.commitSha
      && verdict?.scenarioId === item.id
      && verdict?.expectedSha256 === item.evidenceSha256
      && verdict?.recomputedSha256 === item.evidenceSha256
      && nonblank(verdict?.verifierId)
      && nonblank(verdict?.signatureReference)
      && verdict?.signatureStatus === "PRESENT_NOT_CRYPTOGRAPHICALLY_VERIFIED";
    results.push(Object.freeze({
      ...item,
      evidenceAuthenticity:bound?"VERIFIER_ATTESTED":"NOT_VERIFIED",
      verificationReason:bound?"ATTESTATION_BOUND_BUT_TRUST_NOT_ESTABLISHED":"VERIFIER_ATTESTATION_INCOMPLETE_OR_UNTRUSTED"
    }));
  }
  return Object.freeze({...report,results:Object.freeze(results),
    evidenceVerification:typeof verifier==="function"?"ATTESTATION_ONLY_TRUST_NOT_ESTABLISHED":"NO_VERIFIER_CONFIGURED"});
}

export function assertNoAutomaticClosure(report) {
  if (!report || report.closureEligible !== false) throw new TypeError("CONFORMANCE_REPORT_INVALID");
  return Object.freeze({
    aud9_01:"OPEN_P0_PENDING_INDEPENDENT_REVIEW_AND_CEO_HOMOLOGATION",
    aud9_02:"OPEN_P0_PENDING_INDEPENDENT_REVIEW_AND_CEO_HOMOLOGATION"
  });
}
