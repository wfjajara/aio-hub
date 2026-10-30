/**
 * Database-neutral ports and transactional outbox reference state machine.
 * No adapter is connected here. A concrete adapter must implement these
 * contracts atomically in its chosen persistence engine.
 */
import { ConflictError, OUTCOMES, assertSafeAutomaticRetry, classifyOutcome } from "./reference-model.mjs";

export const OUTBOX_STATES = Object.freeze([
  "PENDING", "CLAIMED", "DISPATCHING", "RECONCILING",
  "COMMITTED", "NO_EFFECT", "PARTIAL", "UNKNOWN", "CONFLICT"
]);

export function makeIdempotencyKey({ tenantId, operation, commandId }) {
  for (const [key, value] of Object.entries({ tenantId, operation, commandId })) {
    if (typeof value !== "string" || value.trim() === "") {
      throw new TypeError(`IDEMPOTENCY_KEY_MISSING_PART:${key}`);
    }
  }
  return [tenantId, operation, commandId].map(encodeURIComponent).join(":");
}

export function assertExecutionEnvelope(envelope) {
  const required = ["commandId", "tenantId", "operation", "resourceId", "ownerId", "fencingToken", "idempotencyKey", "authorizationRef"];
  const missing = required.filter((key) => envelope?.[key] === undefined || envelope?.[key] === null || envelope?.[key] === "");
  if (missing.length) throw new TypeError(`EXECUTION_ENVELOPE_MISSING:${missing.join(",")}`);
  if (!Number.isSafeInteger(envelope.fencingToken) || envelope.fencingToken <= 0) {
    throw new TypeError("EXECUTION_ENVELOPE_INVALID_FENCING_TOKEN");
  }
  return Object.freeze({ ...envelope });
}

const ALLOWED = Object.freeze({
  PENDING: ["CLAIMED"],
  CLAIMED: ["DISPATCHING", "PENDING", "UNKNOWN"],
  DISPATCHING: ["RECONCILING", "COMMITTED", "NO_EFFECT", "PARTIAL", "UNKNOWN", "CONFLICT"],
  RECONCILING: ["COMMITTED", "NO_EFFECT", "PARTIAL", "UNKNOWN", "CONFLICT"],
  COMMITTED: [],
  NO_EFFECT: ["PENDING"],
  PARTIAL: ["RECONCILING"],
  UNKNOWN: ["RECONCILING"],
  CONFLICT: ["RECONCILING"]
});

export class OutboxReference {
  #items = new Map();

  enqueue({ id, idempotencyKey, payloadDigest, destinationId, operation }) {
    for (const [key, value] of Object.entries({ id, idempotencyKey, payloadDigest, destinationId, operation })) {
      if (typeof value !== "string" || value.trim() === "") throw new TypeError(`OUTBOX_MISSING:${key}`);
    }
    const existing = this.#items.get(idempotencyKey);
    if (existing) {
      if (existing.payloadDigest !== payloadDigest || existing.destinationId !== destinationId || existing.operation !== operation) {
        throw new ConflictError("IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_INTENT");
      }
      return existing;
    }
    const item = Object.freeze({ id, idempotencyKey, payloadDigest, destinationId, operation, state: "PENDING", attempts: 0 });
    this.#items.set(idempotencyKey, item);
    return item;
  }

  transition(idempotencyKey, nextState) {
    const current = this.#items.get(idempotencyKey);
    if (!current) throw new ConflictError("OUTBOX_ITEM_NOT_FOUND");
    if (!OUTBOX_STATES.includes(nextState) || !ALLOWED[current.state].includes(nextState)) {
      throw new ConflictError(`INVALID_OUTBOX_TRANSITION:${current.state}->${nextState}`);
    }
    const updated = Object.freeze({
      ...current,
      state: nextState,
      attempts: current.attempts + (nextState === "DISPATCHING" ? 1 : 0)
    });
    this.#items.set(idempotencyKey, updated);
    return updated;
  }

  get(idempotencyKey) {
    return this.#items.get(idempotencyKey) ?? null;
  }

  recordOutcome(idempotencyKey, outcome, evidence) {
    if (!OUTCOMES.includes(outcome)) throw new TypeError("INVALID_OUTCOME");
    if (!evidence || typeof evidence !== "object") throw new TypeError("AUTHORITATIVE_OUTCOME_EVIDENCE_REQUIRED");
    const evidencedOutcome = classifyOutcome(evidence);
    if (evidencedOutcome !== outcome) throw new ConflictError(`OUTCOME_EVIDENCE_MISMATCH:${evidencedOutcome}`);
    const mapping = {
      CONFIRMED_COMMITTED: "COMMITTED",
      CONFIRMED_NO_EFFECT: "NO_EFFECT",
      PARTIAL_EFFECT: "PARTIAL",
      OUTCOME_UNKNOWN: "UNKNOWN",
      CONFLICTING_EVIDENCE: "CONFLICT"
    };
    return this.transition(idempotencyKey, mapping[outcome]);
  }

  assertRetryable(idempotencyKey) {
    const item = this.#items.get(idempotencyKey);
    if (!item) throw new ConflictError("OUTBOX_ITEM_NOT_FOUND");
    if (item.state !== "NO_EFFECT") {
      throw new ConflictError("OUTBOX_RETRY_BLOCKED_UNLESS_CONFIRMED_NO_EFFECT");
    }
    assertSafeAutomaticRetry("CONFIRMED_NO_EFFECT");
    return true;
  }

  requeueAfterConfirmedNoEffect(idempotencyKey) {
    this.assertRetryable(idempotencyKey);
    return this.transition(idempotencyKey, "PENDING");
  }
}

/**
 * Adapter contract (documentation by executable shape):
 * reserve(resourceId, ownerId, now, leaseMs) -> Reservation
 * renew(reservation, now, leaseMs) -> Reservation
 * insertOutbox(command, idempotencyKey) -> OutboxRecord
 * claimOutbox(workerId, now, leaseMs) -> OutboxRecord | null
 * commitDispatchAndOutboxResult(recordId, result) -> void
 * readAuthoritativeOutcome(destinationId, operation, idempotencyKey) -> Evidence
 *
 * reserve + command acceptance + outbox insert must be one transaction.
 * Fencing validation must be enforced by the destination/effect boundary,
 * not solely by this orchestration process.
 */
export const REQUIRED_ADAPTER_METHODS = Object.freeze([
  "reserve", "renew", "insertOutbox", "claimOutbox",
  "commitDispatchAndOutboxResult", "readAuthoritativeOutcome"
]);
