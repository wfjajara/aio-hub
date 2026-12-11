/**
 * Executable, database-neutral DestinationContract validation.
 *
 * Structural validation is not proof of evidence authenticity. A destination-
 * specific verifier must authenticate provenance/signatures before evidence
 * can be accepted as authoritative.
 */
import { ConflictError } from "./reference-model.mjs";

export const DESTINATION_CONTRACT_REQUIRED_FIELDS = Object.freeze([
  "contractId", "version", "destinationId", "operation",
  "systemOfRecord", "readbackAuthorityId", "requestSchemaId",
  "idempotencyScope", "commitPoint", "commitSemantics",
  "atomicityBoundary", "fencingEnforcement", "consistencyModel",
  "maxReadbackWindowMs", "readbackQueryId", "partialEffectPolicy",
  "failureSemantics", "retryPolicy", "unknownOutcomePolicy",
  "auditRetentionDays", "correlationIdPolicy", "owner", "approvalState"
]);

export const EVIDENCE_REQUIRED_FIELDS = Object.freeze([
  "authorityId", "destinationId", "operation", "idempotencyKey",
  "payloadDigest", "correlationId", "observedAt", "outcome",
  "authorityRecordId", "provenance"
]);

const TERMINAL_OUTCOMES = new Set([
  "CONFIRMED_COMMITTED", "CONFIRMED_NO_EFFECT",
  "PARTIAL_EFFECT", "OUTCOME_UNKNOWN", "CONFLICTING_EVIDENCE"
]);

function requireNonEmptyString(value, code) {
  if (typeof value !== "string" || value.trim() === "") throw new TypeError(code);
}

export function validateDestinationContract(contract) {
  if (!contract || typeof contract !== "object" || Array.isArray(contract)) {
    throw new TypeError("DESTINATION_CONTRACT_OBJECT_REQUIRED");
  }
  const missing = DESTINATION_CONTRACT_REQUIRED_FIELDS.filter((field) =>
    contract[field] === undefined || contract[field] === null ||
    contract[field] === ""
  );
  if (missing.length) throw new TypeError(`DESTINATION_CONTRACT_MISSING:${missing.join(",")}`);

  for (const field of DESTINATION_CONTRACT_REQUIRED_FIELDS) {
    if (field !== "maxReadbackWindowMs" && field !== "auditRetentionDays") {
      requireNonEmptyString(contract[field], `DESTINATION_CONTRACT_INVALID:${field}`);
    }
  }
  if (!Number.isSafeInteger(contract.maxReadbackWindowMs) || contract.maxReadbackWindowMs < 0) {
    throw new TypeError("DESTINATION_CONTRACT_INVALID:maxReadbackWindowMs");
  }
  if (!Number.isSafeInteger(contract.auditRetentionDays) || contract.auditRetentionDays < 1) {
    throw new TypeError("DESTINATION_CONTRACT_INVALID:auditRetentionDays");
  }
  if (!["APPROVED", "DRAFT", "SUSPENDED", "REVOKED"].includes(contract.approvalState)) {
    throw new TypeError("DESTINATION_CONTRACT_INVALID:approvalState");
  }
  return Object.freeze({ ...contract });
}

export function bindEvidenceToExecution({ contract, execution, evidence }) {
  const validContract = validateDestinationContract(contract);
  if (!execution || typeof execution !== "object") {
    throw new TypeError("EXECUTION_BINDING_REQUIRED");
  }
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) {
    throw new TypeError("AUTHORITATIVE_EVIDENCE_OBJECT_REQUIRED");
  }

  const missing = EVIDENCE_REQUIRED_FIELDS.filter((field) =>
    evidence[field] === undefined || evidence[field] === null || evidence[field] === ""
  );
  if (missing.length) throw new TypeError(`EVIDENCE_MISSING:${missing.join(",")}`);

  const expected = {
    authorityId: validContract.readbackAuthorityId,
    destinationId: validContract.destinationId,
    operation: validContract.operation,
    idempotencyKey: execution.idempotencyKey,
    payloadDigest: execution.payloadDigest,
    correlationId: execution.correlationId
  };
  for (const [field, value] of Object.entries(expected)) {
    if (evidence[field] !== value) {
      throw new ConflictError(`EVIDENCE_BINDING_MISMATCH:${field}`);
    }
  }
  if (!TERMINAL_OUTCOMES.has(evidence.outcome)) {
    throw new TypeError("EVIDENCE_INVALID_OUTCOME");
  }
  if (typeof evidence.authorityRecordId !== "string" || !evidence.authorityRecordId.trim()) {
    throw new TypeError("EVIDENCE_AUTHORITY_RECORD_ID_REQUIRED");
  }
  if (typeof evidence.provenance !== "object" || evidence.provenance === null) {
    throw new TypeError("EVIDENCE_PROVENANCE_REQUIRED");
  }
  const observedAt = Date.parse(evidence.observedAt);
  if (!Number.isFinite(observedAt)) throw new TypeError("EVIDENCE_INVALID_OBSERVED_AT");

  // No claim of authenticity is made here. This object is bound structurally;
  // cryptographic/provider verification remains a mandatory separate step.
  return Object.freeze({
    contractId: validContract.contractId,
    contractVersion: validContract.version,
    authorityId: evidence.authorityId,
    destinationId: evidence.destinationId,
    operation: evidence.operation,
    idempotencyKey: evidence.idempotencyKey,
    payloadDigest: evidence.payloadDigest,
    correlationId: evidence.correlationId,
    observedAt: evidence.observedAt,
    outcome: evidence.outcome,
    authorityRecordId: evidence.authorityRecordId,
    provenance: Object.freeze({ ...evidence.provenance }),
    authenticity: "NOT_VERIFIED"
  });
}

export async function verifyBoundEvidence({ boundEvidence, verifier }) {
  if (!boundEvidence || typeof boundEvidence !== "object") {
    throw new TypeError("BOUND_EVIDENCE_REQUIRED");
  }
  if (boundEvidence.authenticity !== "NOT_VERIFIED") {
    throw new ConflictError("EVIDENCE_STATE_INVALID");
  }
  if (typeof verifier !== "function") {
    throw new TypeError("DESTINATION_EVIDENCE_VERIFIER_REQUIRED");
  }
  const verified = await verifier(boundEvidence);
  if (verified !== true) throw new ConflictError("AUTHORITATIVE_EVIDENCE_VERIFICATION_FAILED");
  return Object.freeze({ ...boundEvidence, authenticity: "VERIFIED_BY_CONFIGURED_VERIFIER" });
}

export function assertContractAllowsAutonomousExecution(contract) {
  const valid = validateDestinationContract(contract);
  if (valid.approvalState !== "APPROVED") {
    throw new ConflictError("DESTINATION_CONTRACT_NOT_APPROVED");
  }
  return true;
}
