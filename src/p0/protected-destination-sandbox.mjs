/**
 * In-memory protected destination sandbox.
 *
 * This module demonstrates atomic effect-boundary checks in one process.
 * It is NOT durable, distributed, or a production destination.
 */
import { createHash } from "node:crypto";
import { ConflictError } from "./reference-model.mjs";

function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    const encoded = JSON.stringify(value);
    if (encoded === undefined) throw new TypeError("PAYLOAD_NOT_CANONICAL_JSON");
    return encoded;
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.keys(value).sort().map(key =>
    `${JSON.stringify(key)}:${canonicalJson(value[key])}`);
  return `{${entries.join(",")}}`;
}

export function digestDestinationPayload(payload) {
  return createHash("sha256").update(canonicalJson(payload)).digest("hex");
}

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
    const actualDigest = digestDestinationPayload(payload);
    if (!/^[a-f0-9]{64}$/i.test(payloadDigest) || payloadDigest !== actualDigest) {
      throw new ConflictError("DESTINATION_PAYLOAD_DIGEST_MISMATCH");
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
