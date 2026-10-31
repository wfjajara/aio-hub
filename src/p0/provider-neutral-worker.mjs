import { validateProviderAdapter } from "./provider-adapter-port.mjs";

const TERMINAL_OUTCOMES = new Set(["COMMITTED", "NO_EFFECT", "PARTIAL", "CONFLICT"]);

function requireText(value, field) {
  if (typeof value !== "string" || !value.trim()) {
    throw new TypeError(`WORKER_INPUT_REQUIRED:${field}`);
  }
}

function validateClaim(claimed, workerId) {
  if (!claimed || typeof claimed !== "object" || Array.isArray(claimed)) {
    throw new TypeError("WORKER_CLAIM_OBJECT_REQUIRED");
  }
  for (const [field, value] of Object.entries({
    outboxId: claimed.outbox_id,
    commandId: claimed.command_id,
    destinationId: claimed.destination_id,
    operation: claimed.operation,
    idempotencyKey: claimed.idempotency_key,
    payloadDigest: claimed.payload_sha256,
    contractId: claimed.contract_id,
    contractVersion: claimed.contract_version,
    contractSha256: claimed.contract_sha256,
    workerId
  })) requireText(value, field);
  if (claimed.state !== "CLAIMED" || claimed.claim_owner !== workerId) {
    throw new Error("WORKER_CLAIM_NOT_OWNED");
  }
  if (!/^[a-f0-9]{64}$/.test(claimed.payload_sha256) ||
      !/^[a-f0-9]{64}$/.test(claimed.contract_sha256)) {
    throw new TypeError("WORKER_DIGEST_INVALID");
  }
}

function validateAuthority(authority) {
  if (!authority || typeof authority !== "object") {
    throw new TypeError("WORKER_AUTHORITY_BINDING_REQUIRED");
  }
  requireText(authority.scopeId, "scopeId");
  requireText(authority.ownerId, "ownerId");
  requireText(authority.authorityEpoch, "authorityEpoch");
  if (!Number.isSafeInteger(authority.fencingGeneration) || authority.fencingGeneration <= 0) {
    throw new TypeError("WORKER_FENCING_GENERATION_INVALID");
  }
}

/**
 * Runs one already-claimed outbox item through the durable contract gate.
 * The adapter is injected; this module never performs network I/O itself.
 *
 * A successful execute response is not treated as proof of effect. The worker
 * moves the attempt to UNKNOWN, reconciles via readback, and only asks the
 * coordination store to finalize after adapter evidence verification.
 */
export async function dispatchClaimedOutboxItem({
  coordination, claimed, authority, workerId, adapter
}) {
  if (!coordination || typeof coordination.lockDispatchForContract !== "function" ||
      typeof coordination.markDispatchAttemptUnknown !== "function" ||
      typeof coordination.beginDispatchReconciliation !== "function" ||
      typeof coordination.verifyDispatchOutcome !== "function") {
    throw new TypeError("WORKER_COORDINATION_PORT_INCOMPLETE");
  }
  validateClaim(claimed, workerId);
  validateAuthority(authority);

  const capability = validateProviderAdapter(adapter);
  if (capability.destinationId !== claimed.destination_id ||
      capability.operation !== claimed.operation) {
    throw new Error("WORKER_ADAPTER_TARGET_MISMATCH");
  }
  if (capability.enforcementMode === "MANUAL_ONLY") {
    throw new Error("WORKER_AUTONOMOUS_DISPATCH_BLOCKED");
  }

  // The PostgreSQL gate re-reads the persisted command, contract, claim,
  // epoch, owner, lease and fencing generation. Caller fields alone do not
  // authorize an effect.
  const gate = await coordination.lockDispatchForContract({
    scopeId: authority.scopeId,
    authorityEpoch: authority.authorityEpoch,
    fencingGeneration: authority.fencingGeneration,
    ownerId: authority.ownerId,
    commandId: claimed.command_id,
    outboxId: claimed.outbox_id,
    workerId,
    contractId: claimed.contract_id,
    contractVersion: claimed.contract_version,
    contractSha256: claimed.contract_sha256
  });
  if (!gate || gate.authorized !== true || typeof gate.attemptId !== "string" ||
      gate.destinationId !== claimed.destination_id || gate.operation !== claimed.operation) {
    throw new Error("WORKER_DURABLE_DISPATCH_GATE_REJECTED");
  }
  const expectedEnforcement = {
    DESTINATION_FENCING: "NATIVE_FENCING",
    IDEMPOTENCY_AND_AUTHORITATIVE_READBACK: "IDEMPOTENCY_AND_READBACK"
  }[capability.enforcementMode];
  if (!expectedEnforcement || gate.fencingMode !== expectedEnforcement) {
    throw new Error("WORKER_ADAPTER_ENFORCEMENT_CONTRACT_MISMATCH");
  }

  const intent = Object.freeze({
    commandId: claimed.command_id,
    outboxId: claimed.outbox_id,
    destinationId: claimed.destination_id,
    operation: claimed.operation,
    idempotencyKey: claimed.idempotency_key,
    payloadDigest: claimed.payload_sha256,
    payload: claimed.payload,
    contractId: claimed.contract_id,
    contractVersion: claimed.contract_version,
    contractSha256: claimed.contract_sha256,
    authorityEpoch: authority.authorityEpoch,
    fencingGeneration: authority.fencingGeneration
  });

  let executionReference = null;
  let executeError = null;
  try {
    const execution = await adapter.execute(
      intent,
      Object.freeze({
        authorityEpoch: authority.authorityEpoch,
        fencingGeneration: authority.fencingGeneration
      }),
      claimed.idempotency_key
    );
    if (execution && typeof execution.reference === "string" && execution.reference.trim()) {
      executionReference = execution.reference;
    }
  } catch (error) {
    // The provider may have applied the effect before the connection failed.
    // Never retry or infer NO_EFFECT from an exception.
    executeError = error;
  }

  try {
    await coordination.markDispatchAttemptUnknown({
      attemptId: gate.attemptId,
      workerId,
      reason: executeError
        ? "adapter_execute_error_outcome_may_be_ambiguous"
        : "execute_response_requires_authoritative_readback"
    });
  } catch {
    // Keep the durable INTENT unresolved. The coordination gate must block
    // subsequent attempts until an authorized reconciler resolves it.
    return Object.freeze({
      state: "UNKNOWN",
      attemptId: gate.attemptId,
      retryAllowed: false,
      reason: "UNKNOWN_STATE_PERSISTENCE_NOT_CONFIRMED"
    });
  }

  try {
    await coordination.beginDispatchReconciliation({
      attemptId: gate.attemptId,
      workerId,
      reconciliationReference: `worker-readback:${gate.attemptId}`
    });
  } catch {
    return Object.freeze({
      state: "UNKNOWN",
      attemptId: gate.attemptId,
      retryAllowed: false,
      reason: "RECONCILIATION_START_NOT_CONFIRMED"
    });
  }

  try {
    const readback = await adapter.readback(Object.freeze({
      executionReference,
      idempotencyKey: claimed.idempotency_key,
      attemptId: gate.attemptId,
      intent
    }));
    const verified = await adapter.verifyEvidence(
      readback,
      intent,
      Object.freeze({ attemptId: gate.attemptId, workerId })
    );

    if (!verified || verified.verified !== true ||
        !TERMINAL_OUTCOMES.has(verified.outcome) ||
        verified.outcome !== readback?.outcome ||
        typeof verified.authorityId !== "string" || !verified.authorityId.trim() ||
        typeof verified.reference !== "string" || !verified.reference.trim() ||
        typeof verified.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(verified.sha256)) {
      throw new Error("WORKER_AUTHORITATIVE_READBACK_VERIFICATION_FAILED");
    }

    const finalized = await coordination.verifyDispatchOutcome({
      attemptId: gate.attemptId,
      workerId,
      outcome: verified.outcome,
      evidenceReference: verified.reference
    });
    if (!finalized || finalized.verified !== true ||
        finalized.terminalTransitionApplied !== true) {
      throw new Error("WORKER_DURABLE_FINALIZATION_NOT_CONFIRMED");
    }
    return Object.freeze({
      state: verified.outcome,
      attemptId: gate.attemptId,
      retryAllowed: verified.outcome === "NO_EFFECT" && finalized.retryAllowed === true,
      evidenceReference: verified.reference,
      authorityId: verified.authorityId
    });
  } catch {
    // Leave RECONCILING unresolved. No retry is allowed until a trusted
    // reconciler obtains and verifies authoritative destination evidence.
    return Object.freeze({
      state: "UNKNOWN",
      attemptId: gate.attemptId,
      retryAllowed: false,
      reason: "READBACK_OR_FINALIZATION_UNRESOLVED"
    });
  }
}
