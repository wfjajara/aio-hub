/**
 * Pure lifecycle rules for the durable dispatch-attempt ledger.
 * No transition here performs a provider call or authenticates provider evidence.
 */
export const DISPATCH_ATTEMPT_STATES = Object.freeze([
  "INTENT","UNKNOWN","RECONCILING","COMMITTED","NO_EFFECT","PARTIAL","CONFLICT","BLOCKED"
]);

const transitions = Object.freeze({
  INTENT: new Set(["UNKNOWN","RECONCILING","COMMITTED","NO_EFFECT","PARTIAL","CONFLICT","BLOCKED"]),
  UNKNOWN: new Set(["RECONCILING","COMMITTED","NO_EFFECT","PARTIAL","CONFLICT","BLOCKED"]),
  RECONCILING: new Set(["UNKNOWN","COMMITTED","NO_EFFECT","PARTIAL","CONFLICT","BLOCKED"]),
  NO_EFFECT: new Set(),
  COMMITTED: new Set(),
  PARTIAL: new Set(),
  CONFLICT: new Set(),
  BLOCKED: new Set()
});

export function transitionDispatchAttempt(current, next, evidence = {}) {
  if (!DISPATCH_ATTEMPT_STATES.includes(current) || !DISPATCH_ATTEMPT_STATES.includes(next)) {
    throw new TypeError("DISPATCH_ATTEMPT_STATE_INVALID");
  }
  if (!transitions[current].has(next)) {
    throw new Error(`DISPATCH_ATTEMPT_TRANSITION_FORBIDDEN:${current}->${next}`);
  }
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) {
    throw new TypeError("DISPATCH_ATTEMPT_EVIDENCE_OBJECT_REQUIRED");
  }
  if (["COMMITTED","NO_EFFECT","PARTIAL","CONFLICT"].includes(next)) {
    if (typeof evidence.reference !== "string" || !evidence.reference.trim()) {
      throw new TypeError("AUTHORITATIVE_OUTCOME_REFERENCE_REQUIRED");
    }
    if (typeof evidence.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(evidence.sha256)) {
      throw new TypeError("AUTHORITATIVE_OUTCOME_DIGEST_REQUIRED");
    }
    if (evidence.authorityVerified !== true) {
      throw new Error("OUTCOME_AUTHORITY_NOT_VERIFIED");
    }
  }
  if (next === "UNKNOWN" && typeof evidence.reason !== "string") {
    throw new TypeError("UNKNOWN_OUTCOME_REASON_REQUIRED");
  }
  if (next === "RECONCILING" && typeof evidence.reconciliationReference !== "string") {
    throw new TypeError("RECONCILIATION_REFERENCE_REQUIRED");
  }
  return Object.freeze({state:next, evidence:Object.freeze({...evidence})});
}

export function assertRetryAllowed(attempt) {
  if (!attempt || typeof attempt !== "object") throw new TypeError("DISPATCH_ATTEMPT_REQUIRED");
  if (attempt.state !== "NO_EFFECT") {
    throw new Error("RETRY_BLOCKED_UNTIL_AUTHORITATIVE_NO_EFFECT");
  }
  if (attempt.authorityVerified !== true || typeof attempt.evidenceReference !== "string" ||
      !attempt.evidenceReference.trim()) {
    throw new Error("RETRY_BLOCKED_WITHOUT_VERIFIED_NO_EFFECT_EVIDENCE");
  }
  return true;
}
