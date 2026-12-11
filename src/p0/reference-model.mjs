/**
 * Isolated reference model for AUD9-01 / AUD9-02.
 *
 * IMPORTANT:
 * - This is an executable domain model, not a durable distributed lock.
 * - The in-memory store is single-process and does not prove DB transactionality.
 * - A production adapter MUST enforce fencing at the protected effect boundary.
 */
export class ConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = "ConflictError";
  }
}

export class UnknownOutcomeError extends Error {
  constructor(message) {
    super(message);
    this.name = "UnknownOutcomeError";
  }
}

export const OUTCOMES = Object.freeze([
  "CONFIRMED_COMMITTED",
  "CONFIRMED_NO_EFFECT",
  "PARTIAL_EFFECT",
  "OUTCOME_UNKNOWN",
  "CONFLICTING_EVIDENCE"
]);

export class InMemoryReservationModel {
  #records = new Map();
  #nextToken = 0;

  acquire(resourceId, ownerId, now, leaseMs) {
    if (!resourceId || !ownerId) throw new TypeError("resourceId and ownerId are required");
    if (!Number.isFinite(now) || !Number.isFinite(leaseMs) || leaseMs <= 0) {
      throw new TypeError("now and positive leaseMs are required");
    }

    const current = this.#records.get(resourceId);
    if (current && current.leaseUntil > now) {
      throw new ConflictError("RESOURCE_ALREADY_RESERVED");
    }

    const fencingToken = ++this.#nextToken;
    const reservation = Object.freeze({
      resourceId,
      ownerId,
      fencingToken,
      leaseUntil: now + leaseMs
    });
    this.#records.set(resourceId, reservation);
    return reservation;
  }

  renew(reservation, now, leaseMs) {
    const current = this.#records.get(reservation.resourceId);
    if (!current || current.ownerId !== reservation.ownerId ||
        current.fencingToken !== reservation.fencingToken ||
        current.leaseUntil <= now) {
      throw new ConflictError("RESERVATION_NOT_CURRENT");
    }
    if (!Number.isFinite(leaseMs) || leaseMs <= 0) throw new TypeError("positive leaseMs required");
    const renewed = Object.freeze({ ...current, leaseUntil: now + leaseMs });
    this.#records.set(reservation.resourceId, renewed);
    return renewed;
  }

  current(resourceId) {
    return this.#records.get(resourceId) ?? null;
  }

  assertCurrentAtEffectBoundary(resourceId, fencingToken, now) {
    const current = this.#records.get(resourceId);
    if (!current || current.leaseUntil <= now || current.fencingToken !== fencingToken) {
      throw new ConflictError("STALE_FENCING_TOKEN_REJECTED_AT_EFFECT_BOUNDARY");
    }
    return true;
  }
}

export function validateDestinationContract(contract) {
  const required = [
    "destinationId", "operation", "authority", "commitSemantics",
    "idempotencyScope", "readbackAuthority", "consistencyWindowMs",
    "partialEffectPolicy", "unknownOutcomePolicy", "retryPolicy"
  ];
  const missing = required.filter((key) => contract?.[key] === undefined ||
    contract?.[key] === null || contract?.[key] === "");
  if (missing.length) throw new TypeError(`DESTINATION_CONTRACT_MISSING:${missing.join(",")}`);
  if (!Number.isFinite(contract.consistencyWindowMs) || contract.consistencyWindowMs < 0) {
    throw new TypeError("DESTINATION_CONTRACT_INVALID_CONSISTENCY_WINDOW");
  }
  if (!["BLOCK_AND_RECONCILE", "MANUAL_REVIEW"].includes(contract.unknownOutcomePolicy)) {
    throw new TypeError("UNKNOWN_OUTCOME_MUST_BLOCK_AUTOMATIC_RETRY");
  }
  return Object.freeze({ ...contract });
}

/**
 * Classify evidence conservatively. Absence, timeout and transport errors
 * are not proof that no effect occurred.
 */
export function classifyOutcome(evidence) {
  if (!evidence || typeof evidence !== "object") throw new TypeError("evidence object required");
  const { authoritativeReadback, requestAccepted, explicitNoEffectProof, partialEffect, contradictory } = evidence;

  if (contradictory) return "CONFLICTING_EVIDENCE";
  if (partialEffect) return "PARTIAL_EFFECT";
  if (authoritativeReadback === "COMMITTED") return "CONFIRMED_COMMITTED";
  if (explicitNoEffectProof === true && authoritativeReadback === "NO_EFFECT") {
    return "CONFIRMED_NO_EFFECT";
  }
  if (requestAccepted === false || evidence.timeout === true || evidence.transportError === true ||
      authoritativeReadback === "NOT_FOUND" || authoritativeReadback == null) {
    return "OUTCOME_UNKNOWN";
  }
  return "OUTCOME_UNKNOWN";
}

export function assertSafeAutomaticRetry(outcome) {
  if (!OUTCOMES.includes(outcome)) throw new TypeError("invalid outcome");
  if (outcome !== "CONFIRMED_NO_EFFECT") {
    throw new UnknownOutcomeError("AUTOMATIC_RETRY_BLOCKED_UNLESS_NO_EFFECT_IS_AUTHORITATIVELY_CONFIRMED");
  }
  return true;
}
