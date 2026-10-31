const TERMINAL = new Set(["COMMITTED","NO_EFFECT","PARTIAL","CONFLICT","BLOCKED"]);
const RECOVERABLE = new Set(["INTENT","UNKNOWN","RECONCILING"]);

const required = (value, code) => {
  if (typeof value !== "string" || !value.trim()) throw new TypeError(code);
  return value;
};

/**
 * Pure recovery-ownership rules. This module does not persist leases, authenticate
 * identities, or contact a destination. A database adapter must enforce these
 * transitions atomically with row locks and database time.
 */
export function acquireRecoveryOwnership(current, input, now) {
  required(input?.recoveryId, "RECOVERY_ID_REQUIRED");
  required(input?.attemptId, "ATTEMPT_ID_REQUIRED");
  required(input?.reconcilerId, "RECONCILER_ID_REQUIRED");
  required(input?.authorityEpoch, "AUTHORITY_EPOCH_REQUIRED");
  if (!Number.isSafeInteger(input.leaseMs) || input.leaseMs <= 0) {
    throw new TypeError("RECOVERY_LEASE_INVALID");
  }
  if (!Number.isFinite(now)) throw new TypeError("RECOVERY_NOW_INVALID");
  if (!input.authorized) throw new Error("RECONCILER_NOT_AUTHORIZED");
  if (!RECOVERABLE.has(input.attemptState)) throw new Error("ATTEMPT_NOT_RECOVERABLE");
  if (input.currentAuthorityEpoch !== input.authorityEpoch) {
    throw new Error("RECOVERY_AUTHORITY_EPOCH_NOT_CURRENT");
  }

  if (current && current.attemptId !== input.attemptId) {
    throw new Error("RECOVERY_OWNERSHIP_ATTEMPT_MISMATCH");
  }
  if (current && current.state === "ACTIVE" && current.leaseUntil > now) {
    if (current.reconcilerId !== input.reconcilerId) {
      throw new Error("RECOVERY_OWNED_BY_LIVE_RECONCILER");
    }
    throw new Error("RECOVERY_OWNERSHIP_ALREADY_HELD");
  }

  const generation = current ? current.generation + 1 : 1;
  if (!Number.isSafeInteger(generation) || generation <= 0) {
    throw new Error("RECOVERY_GENERATION_INVALID");
  }
  return Object.freeze({
    recoveryId: input.recoveryId,
    attemptId: input.attemptId,
    reconcilerId: input.reconcilerId,
    authorityEpoch: input.authorityEpoch,
    generation,
    state: "ACTIVE",
    leaseUntil: now + input.leaseMs
  });
}

export function assertRecoveryOwnershipCurrent(ownership, input, now) {
  if (!ownership || ownership.state !== "ACTIVE" ||
      ownership.recoveryId !== input?.recoveryId ||
      ownership.attemptId !== input?.attemptId ||
      ownership.reconcilerId !== input?.reconcilerId ||
      ownership.generation !== input?.generation ||
      ownership.authorityEpoch !== input?.authorityEpoch ||
      ownership.leaseUntil <= now ||
      input?.currentAuthorityEpoch !== input?.authorityEpoch ||
      input?.attemptState !== "RECONCILING" ||
      !input?.authorized) {
    throw new Error("RECOVERY_OWNERSHIP_NOT_CURRENT");
  }
  return true;
}

export function releaseRecoveryOwnership(ownership, input) {
  if (!ownership || ownership.state !== "ACTIVE" ||
      ownership.recoveryId !== input?.recoveryId ||
      ownership.reconcilerId !== input?.reconcilerId ||
      ownership.generation !== input?.generation) {
    throw new Error("RECOVERY_OWNERSHIP_NOT_CURRENT");
  }
  if (!TERMINAL.has(input.attemptState)) {
    throw new Error("RECOVERY_CANNOT_RELEASE_BEFORE_TERMINAL_OUTCOME");
  }
  return Object.freeze({...ownership, state: "RELEASED", leaseUntil: null});
}
