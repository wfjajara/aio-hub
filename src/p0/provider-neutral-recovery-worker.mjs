import { createHash } from "node:crypto";

/**
 * Resume a persisted UNKNOWN attempt from a fresh process/worker identity.
 * This path is readback-only: it never invokes adapter.execute().
 */
export async function recoverUnknownDispatchAttempt({
  coordination,attemptId,authorityEpoch,reconcilerId,authorizationRef,leaseMs,adapter
}) {
  for (const [key,value] of Object.entries({attemptId,authorityEpoch,reconcilerId,authorizationRef})) {
    if (typeof value!=="string" || !value.trim()) throw new TypeError(`RECOVERY_INPUT_REQUIRED:${key}`);
  }
  if (!Number.isSafeInteger(leaseMs) || leaseMs<=0) throw new TypeError("RECOVERY_LEASE_INVALID");
  for (const method of ["getDispatchAttemptForRecovery","acquireRecoveryOwnership",
    "assertRecoveryOwnershipCurrent","verifyDispatchOutcome","releaseRecoveryOwnership"]) {
    if (typeof coordination?.[method]!=="function") throw new TypeError(`RECOVERY_COORDINATION_METHOD_REQUIRED:${method}`);
  }
  if (!adapter || typeof adapter.readback!=="function" || typeof adapter.verifyEvidence!=="function") {
    throw new TypeError("RECOVERY_READBACK_ADAPTER_INCOMPLETE");
  }

  const attempt=await coordination.getDispatchAttemptForRecovery({attemptId,authorityEpoch});
  if (attempt.attempt_id!==attemptId || attempt.authority_epoch!==authorityEpoch ||
      !["UNKNOWN","RECONCILING"].includes(attempt.state)) {
    throw new Error("RECOVERY_ATTEMPT_BINDING_MISMATCH");
  }
  if (adapter.destinationId!==attempt.destination_id || adapter.operation!==attempt.operation) {
    throw new Error("RECOVERY_ADAPTER_TARGET_MISMATCH");
  }

  let lease;
  try {
    lease=await coordination.acquireRecoveryOwnership({
      attemptId,reconcilerId,authorizationRef,authorityEpoch,leaseMs
    });
  } catch {
    return Object.freeze({state:"UNKNOWN",attemptId,retryAllowed:false,reason:"RECOVERY_OWNERSHIP_NOT_ACQUIRED"});
  }
  if (!lease || lease.state!=="ACTIVE" || !lease.recoveryId ||
      !Number.isSafeInteger(lease.generation) || lease.generation<=0) {
    return Object.freeze({state:"UNKNOWN",attemptId,retryAllowed:false,reason:"RECOVERY_OWNERSHIP_UNCONFIRMED"});
  }
  const ownership=Object.freeze({recoveryId:lease.recoveryId,attemptId,reconcilerId,
    generation:lease.generation,authorityEpoch});

  try {
    await coordination.assertRecoveryOwnershipCurrent(ownership);
    const intent=Object.freeze({
      commandId:attempt.command_id ?? null,outboxId:attempt.outbox_id,
      destinationId:attempt.destination_id,operation:attempt.operation,
      idempotencyKey:attempt.idempotency_key,payloadDigest:attempt.payload_sha256,
      payload:attempt.payload,contractId:attempt.contract_id,
      contractVersion:attempt.contract_version,contractSha256:attempt.contract_sha256,
      authorityEpoch:attempt.authority_epoch,fencingGeneration:Number(attempt.fencing_generation)
    });
    const readback=await adapter.readback(Object.freeze({
      executionReference:null,idempotencyKey:attempt.idempotency_key,attemptId,intent
    }));
    if (!readback || !["COMMITTED","NO_EFFECT","PARTIAL","CONFLICT"].includes(readback.outcome)) {
      return Object.freeze({state:"UNKNOWN",attemptId,retryAllowed:false,ownership,
        reason:"AUTHORITATIVE_READBACK_INCONCLUSIVE"});
    }
    const evidence=await adapter.verifyEvidence(readback,intent,
      Object.freeze({attemptId,reconcilerId,recoveryGeneration:lease.generation}));
    if (!evidence || evidence.verified!==true || evidence.outcome!==readback.outcome ||
        typeof evidence.authorityId!=="string" || !evidence.authorityId.trim() ||
        typeof evidence.reference!=="string" || !evidence.reference.trim() ||
        typeof evidence.sha256!=="string" || !/^[a-f0-9]{64}$/.test(evidence.sha256)) {
      throw new Error("RECOVERY_EVIDENCE_VERIFICATION_FAILED");
    }
    const finalized=await coordination.verifyDispatchOutcome({
      attemptId,recoveryOwnership:ownership,outcome:evidence.outcome,
      evidenceReference:evidence.reference
    });
    if (!finalized?.verified || !finalized.terminalTransitionApplied) {
      throw new Error("RECOVERY_FINALIZATION_NOT_CONFIRMED");
    }
    let released=false;
    try {
      released=(await coordination.releaseRecoveryOwnership({
        recoveryId:lease.recoveryId,attemptId,reconcilerId,generation:lease.generation
      }))?.state==="RELEASED";
    } catch {}
    return Object.freeze({state:evidence.outcome,attemptId,
      retryAllowed:evidence.outcome==="NO_EFFECT" && finalized.retryAllowed===true,
      evidenceReference:evidence.reference,authorityId:evidence.authorityId,
      recoveryGeneration:lease.generation,recoveryLeaseReleased:released});
  } catch {
    return Object.freeze({state:"UNKNOWN",attemptId,retryAllowed:false,ownership,
      reason:"RECOVERY_READBACK_OR_FINALIZATION_UNRESOLVED"});
  }
}
