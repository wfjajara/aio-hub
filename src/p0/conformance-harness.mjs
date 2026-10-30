/**
 * Database-neutral adapter/destination conformance evidence harness.
 *
 * This harness evaluates evidence emitted by a concrete adapter test runner.
 * It does not itself create transactional guarantees or make a mock conformant.
 */
export const CONFORMANCE_SCENARIOS = Object.freeze([
  ["AC-01", "Concurrent reservations for one resource", "AUD9-01"],
  ["AC-02", "Concurrent reservations for different resources", "AUD9-01"],
  ["AC-03", "Expired lease takeover issues a strictly higher fencing token", "AUD9-01"],
  ["AC-04", "Stale worker effect is rejected at destination boundary", "AUD9-01"],
  ["AC-05", "Stale worker races takeover at commit boundary", "AUD9-01"],
  ["AC-06", "Crash before transaction commit leaves no partial acceptance", "AUD9-01"],
  ["AC-07", "Crash after commit permits authoritative acceptance/outbox readback", "AUD9-01"],
  ["AC-08", "Duplicate command with same intent creates one logical intent", "AUD9-02"],
  ["AC-09", "Idempotency key reused with changed intent is rejected", "AUD9-02"],
  ["AC-10", "Worker crash before dispatch permits safe durable reclaim", "AUD9-01"],
  ["AC-11", "Worker crash after dispatch requires reconciliation before retry", "AUD9-01"],
  ["AC-12", "Committed destination effect with lost response is confirmed by readback", "AUD9-02"],
  ["AC-13", "Authoritative no-effect proof permits guarded new attempt", "AUD9-02"],
  ["AC-14", "Timeout or transport error without proof remains unknown", "AUD9-02"],
  ["AC-15", "Partial effect blocks blind retry and enters repair path", "AUD9-02"],
  ["AC-16", "Conflicting authoritative readbacks block automatic retry", "AUD9-02"],
  ["AC-17", "Readback inside consistency window remains unknown", "AUD9-02"],
  ["AC-18", "Restart preserves claim, dispatch and attempt history", "AUD9-01"],
  ["AC-19", "Restore/failover/clock skew preserve fencing monotonicity", "AUD9-01"],
  ["AC-20", "Tenant boundary and authorization mismatch are rejected and audited", "AUD9-02"],
  ["AC-21", "Replayed or substituted evidence is rejected", "AUD9-02"],
  ["AC-22", "Repeated retry/reconciliation creates no duplicate logical effect", "AUD9-02"]
].map(([id, description, blocker]) => Object.freeze({ id, description, blocker })));

export const REQUIRED_RUN_METADATA = Object.freeze([
  "engine", "engineVersion", "schemaMigrationHash", "adapterBuildHash",
  "destinationContractVersion", "testDataReference", "concurrencySchedule",
  "logsReference", "readbackReference", "independentReviewer"
]);

const ALLOWED_STATUS = new Set(["PASS", "FAIL", "INCONCLUSIVE", "NOT_RUN"]);

function missingFields(value, fields) {
  return fields.filter((field) => value?.[field] === undefined ||
    value?.[field] === null || value?.[field] === "");
}

export function validateConformanceRun(run) {
  if (!run || typeof run !== "object" || Array.isArray(run)) {
    throw new TypeError("CONFORMANCE_RUN_OBJECT_REQUIRED");
  }
  const missingMeta = missingFields(run.metadata, REQUIRED_RUN_METADATA);
  if (missingMeta.length) {
    throw new TypeError(`CONFORMANCE_METADATA_MISSING:${missingMeta.join(",")}`);
  }
  if (!Array.isArray(run.results)) throw new TypeError("CONFORMANCE_RESULTS_ARRAY_REQUIRED");

  const byId = new Map();
  for (const result of run.results) {
    if (!result || typeof result !== "object" || !CONFORMANCE_SCENARIOS.some((s) => s.id === result.id)) {
      throw new TypeError("CONFORMANCE_UNKNOWN_SCENARIO");
    }
    if (byId.has(result.id)) throw new TypeError(`CONFORMANCE_DUPLICATE_SCENARIO:${result.id}`);
    if (!ALLOWED_STATUS.has(result.status)) throw new TypeError(`CONFORMANCE_INVALID_STATUS:${result.id}`);
    if (typeof result.assertionSummary !== "string" || !result.assertionSummary.trim()) {
      throw new TypeError(`CONFORMANCE_ASSERTION_SUMMARY_REQUIRED:${result.id}`);
    }
    if (result.status === "PASS" && (!result.evidenceReference || typeof result.evidenceReference !== "string")) {
      throw new TypeError(`CONFORMANCE_PASS_EVIDENCE_REQUIRED:${result.id}`);
    }
    byId.set(result.id, result);
  }

  const evaluated = CONFORMANCE_SCENARIOS.map((scenario) => {
    const result = byId.get(scenario.id);
    return Object.freeze({
      ...scenario,
      status: result?.status ?? "NOT_RUN",
      assertionSummary: result?.assertionSummary ?? "No result submitted",
      evidenceReference: result?.evidenceReference ?? null
    });
  });
  const passed = evaluated.filter((r) => r.status === "PASS").length;
  const failed = evaluated.filter((r) => r.status === "FAIL").length;
  const inconclusive = evaluated.filter((r) => r.status === "INCONCLUSIVE").length;
  const notRun = evaluated.filter((r) => r.status === "NOT_RUN").length;

  return Object.freeze({
    status: passed === 22 ? "ALL_SCENARIOS_REPORTED_PASS" : "NON_CONFORMANT_OR_INCOMPLETE",
    closureEligible: false,
    counts: Object.freeze({ total: 22, passed, failed, inconclusive, notRun }),
    blockerCounts: Object.freeze({
      AUD9_01: evaluated.filter((r) => r.blocker === "AUD9-01" && r.status !== "PASS").length,
      AUD9_02: evaluated.filter((r) => r.blocker === "AUD9-02" && r.status !== "PASS").length
    }),
    results: Object.freeze(evaluated),
    metadata: Object.freeze({ ...run.metadata })
  });
}

/**
 * Independent reviewer and release governance must make closure decisions.
 * Even 22 reported PASS results are only evidence inputs, never automatic closure.
 */
export function assertNoAutomaticClosure(report) {
  if (!report || report.closureEligible !== false) {
    throw new TypeError("CONFORMANCE_REPORT_INVALID");
  }
  return Object.freeze({
    aud9_01: "OPEN_P0_PENDING_INDEPENDENT_REVIEW_AND_CEO_HOMOLOGATION",
    aud9_02: "OPEN_P0_PENDING_INDEPENDENT_REVIEW_AND_CEO_HOMOLOGATION"
  });
}
