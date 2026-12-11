import { validateProviderAdapter } from "./provider-adapter-port.mjs";

const TERMINAL_OUTCOMES = new Set(["COMMITTED", "NO_EFFECT", "PARTIAL", "CONFLICT"]);

function requireText(value, field) {
  if (typeof value !== "string" || !value.trim()) throw new TypeError(`WORKER_INPUT_REQUIRED:${field}`);
}

function validateClaim(claimed, workerId) {
  if (!claimed || typeof claimed !== "object" || Array.isArray(claimed)) throw new TypeError("WORKER_CLAIM_OBJECT_REQUIRED");
  for (const [field, value] of Object.entries({
    outboxId: claimed.outbox_id, commandId: claimed.command_id, destinationId: claimed.destination_id,
    operation: claimed.operation, idempotencyKey: claimed.idempotency_key, payloadDigest: claimed.payload_sha256,
    contractId: claimed.contract_id, contractVersion: claimed.contract_version,
    contractSha256: claimed.contract_sha256, workerId
  })) requireText(value, field);
  if (claimed.state !== "CLAIMED" || claimed.claim_owner !== workerId) throw new Error("WORKER_CLAIM_NOT_OWNED");
  if (!/^[a-f0-9]{64}$/.test(claimed.payload_sha256) || !/^[a-f0-9]{64}$/.test(claimed.contract_sha256)) {
    throw new TypeError("WORKER_DIGEST_INVALID");
  }
}

function validateAuthority(authority) {
  if (!authority || typeof authority !== "object") throw new TypeError("WORKER_AUTHORITY_BINDING_REQUIRED");
  requireText(authority.scopeId, "scopeId");
  requireText(authority.ownerId, "ownerId");
  requireText(authority.authorityEpoch, "authorityEpoch");
  if (!Number.isSafeInteger(authority.fencingGeneration) || authority.fencingGeneration <= 0) {
    throw new TypeError("WORKER_FENCING_GENERATION_INVALID");
  }
}

function validateRecovery(recovery, workerId) {
  if (!recovery || typeof recovery !== "object") throw new TypeError("WORKER_RECOVERY_AUTHORIZATION_REQUIRED");
  requireText(recovery.reconcilerId, "reconcilerId");
  requireText(recovery.authorizationRef, "authorizationRef");
  if (!Number.isSafeInteger(recovery.leaseMs) || recovery.leaseMs <= 0) throw new TypeError("WORKER_RECOVERY_LEASE_INVALID");
  if (recovery.reconcilerId !== workerId) throw new Error("WORKER_RECOVERY_ACTOR_MISMATCH");
}

/**
 * Runs one claimed outbox item through the durable contract gate.
 * The adapter is injected and this module performs no network I/O itself.
 * Ambiguous execution is handed to durable recovery ownership before readback.
 */
export async function dispatchClaimedOutboxItem({
  coordination, claimed, authority, workerId, adapter, recovery
}) {
  if (!coordination || typeof coordination.lockDispatchForContract !== "function" ||
      typeof coordination.markDispatchAttemptUnknown !== "function" ||
      typeof coordination.acquireRecoveryOwnership !== "function" ||
      typeof coordination.verifyDispatchOutcome !== "function" ||
      typeof coordination.releaseRecoveryOwnership !== "function") {
    throw new TypeError("WORKER_COORDINATION_PORT_INCOMPLETE");
  }
  validateClaim(claimed, workerId);
  validateAuthority(authority);
  validateRecovery(recovery, workerId);

  const capability = validateProviderAdapter(adapter);
  if (capability.destinationId !== claimed.destination_id || capability.operation !== claimed.operation) {
    throw new Error("WORKER_ADAPTER_TARGET_MISMATCH");
  }
  if (capability.enforcementMode === "MANUAL_ONLY") throw new Error("WORKER_AUTONOMOUS_DISPATCH_BLOCKED");

  const gate = await coordination.lockDispatchForContract({
    scopeId: authority.scopeId, authorityEpoch: authority.authorityEpoch,
    fencingGeneration: authority.fencingGeneration, ownerId: authority.ownerId,
    commandId: claimed.command_id, outboxId: claimed.outbox_id, workerId,
    contractId: claimed.contract_id, contractVersion: claimed.contract_version,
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
    commandId: claimed.command_id, outboxId: claimed.outbox_id,
    destinationId: claimed.destination_id, operation: claimed.operation,
    idempotencyKey: claimed.idempotency_key, payloadDigest: claimed.payload_sha256,
    payload: claimed.payload, contractId: claimed.contract_id,
    contractVersion: claimed.contract_version, contractSha256: claimed.contract_sha256,
    authorityEpoch: authority.authorityEpoch, fencingGeneration: authority.fencingGeneration
  });

  let executionReference = null;
  let executeError = null;
  try {
    const execution = await adapter.execute(intent, Object.freeze({
      authorityEpoch: authority.authorityEpoch, fencingGeneration: authority.fencingGeneration
    }), claimed.idempotency_key);
    if (execution && typeof execution.reference === "string" && execution.reference.trim()) {
      executionReference = execution.reference;
    }
  } catch (error) {
    executeError = error; // A timeout/error is ambiguous; never infer NO_EFFECT.
  }

  try {
    await coordination.markDispatchAttemptUnknown({
      attemptId: gate.attemptId, workerId,
      reason: executeError ? "adapter_execute_error_outcome_may_be_ambiguous"
        : "execute_response_requires_authoritative_readback"
    });
  } catch {
    return Object.freeze({state:"UNKNOWN",attemptId:gate.attemptId,retryAllowed:false,
      reason:"UNKNOWN_STATE_PERSISTENCE_NOT_CONFIRMED"});
  }

  let lease;
  try {
    lease = await coordination.acquireRecoveryOwnership({
      attemptId: gate.attemptId, reconcilerId: recovery.reconcilerId,
      authorizationRef: recovery.authorizationRef, authorityEpoch: authority.authorityEpoch,
      leaseMs: recovery.leaseMs
    });
  } catch {
    return Object.freeze({state:"UNKNOWN",attemptId:gate.attemptId,retryAllowed:false,
      reason:"DURABLE_RECOVERY_OWNERSHIP_NOT_ACQUIRED"});
  }
  if (!lease || lease.state !== "ACTIVE" || typeof lease.recoveryId !== "string" ||
      !Number.isSafeInteger(lease.generation) || lease.generation <= 0) {
    return Object.freeze({state:"UNKNOWN",attemptId:gate.attemptId,retryAllowed:false,
      reason:"DURABLE_RECOVERY_OWNERSHIP_UNCONFIRMED"});
  }

  const recoveryOwnership = Object.freeze({
    recoveryId: lease.recoveryId, reconcilerId: recovery.reconcilerId,
    generation: lease.generation, authorityEpoch: authority.authorityEpoch
  });

  try {
    const readback = await adapter.readback(Object.freeze({
      executionReference, idempotencyKey: claimed.idempotency_key, attemptId: gate.attemptId, intent
    }));
    const verified = await adapter.verifyEvidence(
      readback, intent, Object.freeze({attemptId:gate.attemptId,workerId})
    );
    if (!verified || verified.verified !== true || !TERMINAL_OUTCOMES.has(verified.outcome) ||
        verified.outcome !== readback?.outcome || typeof verified.authorityId !== "string" ||
        !verified.authorityId.trim() || typeof verified.reference !== "string" ||
        !verified.reference.trim() || typeof verified.sha256 !== "string" ||
        !/^[a-f0-9]{64}$/.test(verified.sha256)) {
      throw new Error("WORKER_AUTHORITATIVE_READBACK_VERIFICATION_FAILED");
    }

    // The coordination adapter independently verifies evidence and re-checks
    // the current recovery lease at finalization; worker assertions are not proof.
    const finalized = await coordination.verifyDispatchOutcome({
      attemptId: gate.attemptId, recoveryOwnership,
      outcome: verified.outcome, evidenceReference: verified.reference
    });
    if (!finalized || finalized.verified !== true || finalized.terminalTransitionApplied !== true) {
      throw new Error("WORKER_DURABLE_FINALIZATION_NOT_CONFIRMED");
    }

    let recoveryLeaseReleased = false;
    try {
      const released = await coordination.releaseRecoveryOwnership({
        recoveryId: recoveryOwnership.recoveryId, attemptId: gate.attemptId,
        reconcilerId: recoveryOwnership.reconcilerId, generation: recoveryOwnership.generation
      });
      recoveryLeaseReleased = released?.state === "RELEASED";
    } catch { /* Terminal outcome is already durably finalized; preserve that fact. */ }

    return Object.freeze({
      state: verified.outcome, attemptId: gate.attemptId,
      retryAllowed: verified.outcome === "NO_EFFECT" && finalized.retryAllowed === true,
      evidenceReference: verified.reference, authorityId: verified.authorityId,
      recoveryLeaseReleased
    });
  } catch {
    // Lease expiry, takeover, readback failure or verifier rejection blocks retry.
    return Object.freeze({state:"UNKNOWN",attemptId:gate.attemptId,retryAllowed:false,
      recoveryOwnership,reason:"READBACK_OR_FINALIZATION_UNRESOLVED"});
  }
}
