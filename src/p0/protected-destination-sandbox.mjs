/**
 * In-memory protected destination sandbox.
 *
 * This module demonstrates atomic effect-boundary checks in one process.
 * It is NOT durable, distributed, or a production destination.
 */
import { ConflictError } from "./reference-model.mjs";

export class InMemoryProtectedDestination {
  #fences = new Map();
  #effects = new Map();

  acceptFence(resourceId, fencingToken) {
    if (typeof resourceId !== "string" || !resourceId.trim()) {
      throw new TypeError("RESOURCE_ID_REQUIRED");
    }
    if (!Number.isSafeInteger(fencingToken) || fencingToken <= 0) {
      throw new TypeError("INVALID_FENCING_TOKEN");
    }
    const current = this.#fences.get(resourceId) ?? 0;
    if (fencingToken < current) {
      throw new ConflictError("FENCING_TOKEN_REGRESSION");
    }
    this.#fences.set(resourceId, fencingToken);
    return fencingToken;
  }

  applyEffect({ resourceId, fencingToken, idempotencyKey, payloadDigest, operation, payload }) {
    for (const [key, value] of Object.entries({
      resourceId, idempotencyKey, payloadDigest, operation
    })) {
      if (typeof value !== "string" || !value.trim()) {
        throw new TypeError(`EFFECT_ENVELOPE_MISSING:${key}`);
      }
    }
    if (!Number.isSafeInteger(fencingToken) || fencingToken <= 0) {
      throw new TypeError("INVALID_FENCING_TOKEN");
    }

    // The fence comparison and effect write occur synchronously in this
    // single-process model. A real adapter must make them one atomic commit.
    const currentFence = this.#fences.get(resourceId);
    if (currentFence === undefined || fencingToken !== currentFence) {
      throw new ConflictError("STALE_FENCING_TOKEN_REJECTED_AT_EFFECT_BOUNDARY");
    }

    const existing = this.#effects.get(idempotencyKey);
    if (existing) {
      if (existing.resourceId !== resourceId ||
          existing.payloadDigest !== payloadDigest ||
          existing.operation !== operation) {
        throw new ConflictError("IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_EFFECT");
      }
      return Object.freeze({ ...existing, duplicate: true });
    }

    const effect = Object.freeze({
      resourceId, fencingToken, idempotencyKey, payloadDigest,
      operation, payload, committed: true, duplicate: false
    });
    this.#effects.set(idempotencyKey, effect);
    return effect;
  }

  readEffect(idempotencyKey) {
    return this.#effects.get(idempotencyKey) ?? null;
  }

  currentFence(resourceId) {
    return this.#fences.get(resourceId) ?? null;
  }
}
