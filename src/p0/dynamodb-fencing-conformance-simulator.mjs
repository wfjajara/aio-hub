/**
 * Local DynamoDB-protocol conformance simulator.
 *
 * This is a deterministic in-process model for contract/race tests only.
 * It is NOT a DynamoDB emulator and provides no distributed durability,
 * network, AWS SDK, IAM, authentication, or provider-conformance evidence.
 */
import { createHash } from "node:crypto";

export class ConformanceError extends Error {
  constructor(code) {
    super(code);
    this.name = "ConformanceError";
    this.code = code;
  }
}

function canonicalJson(value, ancestors = new Set()) {
  if (value === null) return "null";
  if (typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new ConformanceError("PAYLOAD_NOT_CANONICAL_JSON");
    return JSON.stringify(value);
  }
  if (typeof value !== "object") throw new ConformanceError("PAYLOAD_NOT_CANONICAL_JSON");
  if (ancestors.has(value)) throw new ConformanceError("PAYLOAD_NOT_CANONICAL_JSON");

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      const ownKeys = Reflect.ownKeys(value);
      if (ownKeys.some(key => typeof key === "symbol" ||
          (key !== "length" && (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= value.length)))) {
        throw new ConformanceError("PAYLOAD_NOT_CANONICAL_JSON");
      }
      const items = [];
      for (let i = 0; i < value.length; i++) {
        if (!Object.hasOwn(value, i)) throw new ConformanceError("PAYLOAD_NOT_CANONICAL_JSON");
        const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
        if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) {
          throw new ConformanceError("PAYLOAD_NOT_CANONICAL_JSON");
        }
        items.push(canonicalJson(value[i], ancestors));
      }
      return `[${items.join(",")}]`;
    }

    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new ConformanceError("PAYLOAD_NOT_CANONICAL_JSON");
    }
    const ownKeys = Reflect.ownKeys(value);
    if (ownKeys.some(key => typeof key === "symbol")) {
      throw new ConformanceError("PAYLOAD_NOT_CANONICAL_JSON");
    }
    const keys = ownKeys.sort();
    for (const key of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) {
        throw new ConformanceError("PAYLOAD_NOT_CANONICAL_JSON");
      }
    }
    return `{${keys.map(key =>
      `${JSON.stringify(key)}:${canonicalJson(value[key], ancestors)}`).join(",")}}`;
  } finally {
    ancestors.delete(value);
  }
}

export function digestTestPayload(payload) {
  return createHash("sha256").update(canonicalJson(payload)).digest("hex");
}

const clone = value => structuredClone(value);

export class LocalDestinationConformanceSimulator {
  #fences = new Map();
  #receipts = new Map();
  #unknown = new Map();
  #dispatchReady = new Set();
  #recoveryGateOpen = true;
  #recoveryEpoch = null;

  #fenceKey(resourceId) { return resourceId; }
  #effectKey(resourceId, idempotencyKey) { return `${resourceId}\u0000${idempotencyKey}`; }

  registerGeneration({ resourceId, generation, ownerId, authorityEpoch }) {
    if (!this.#recoveryGateOpen) throw new ConformanceError("RESTORE_RECOVERY_GATE_CLOSED");
    if (![resourceId, ownerId, authorityEpoch].every(v => typeof v === "string" && v.trim())) {
      throw new ConformanceError("FENCE_IDENTITY_REQUIRED");
    }
    if (this.#recoveryEpoch && authorityEpoch !== this.#recoveryEpoch) {
      throw new ConformanceError("RESTORE_AUTHORITY_EPOCH_MISMATCH");
    }
    if (!Number.isSafeInteger(generation) || generation <= 0) {
      throw new ConformanceError("INVALID_FENCE_GENERATION");
    }
    const current = this.#fences.get(this.#fenceKey(resourceId));
    if (current && generation < current.generation) {
      throw new ConformanceError("FENCE_GENERATION_REGRESSION");
    }
    if (current && generation === current.generation &&
        (ownerId !== current.ownerId || authorityEpoch !== current.authorityEpoch)) {
      throw new ConformanceError("FENCE_GENERATION_OWNER_CONFLICT");
    }
    if (!current || generation > current.generation) {
      this.#fences.set(this.#fenceKey(resourceId), {
        resourceId, generation, ownerId, authorityEpoch
      });
    }
    this.#dispatchReady.delete(resourceId);
    return Object.freeze({ ...this.#fences.get(resourceId), registered: true });
  }

  confirmGeneration({ resourceId, generation, ownerId, authorityEpoch }) {
    if (!this.#recoveryGateOpen) throw new ConformanceError("RESTORE_RECOVERY_GATE_CLOSED");
    if (this.#recoveryEpoch && authorityEpoch !== this.#recoveryEpoch) {
      throw new ConformanceError("RESTORE_AUTHORITY_EPOCH_MISMATCH");
    }
    const current = this.#fences.get(this.#fenceKey(resourceId));
    if (!current || current.generation !== generation ||
        current.ownerId !== ownerId || current.authorityEpoch !== authorityEpoch) {
      throw new ConformanceError("FENCE_READBACK_MISMATCH");
    }
    this.#dispatchReady.add(resourceId);
    return Object.freeze({ ...current, confirmed: true });
  }

  executeEffect(input, { fault = "NONE" } = {}) {
    const { resourceId, generation, ownerId, authorityEpoch, idempotencyKey,
      operation, payload, correlationId } = input ?? {};
    if (![resourceId, ownerId, authorityEpoch, idempotencyKey, operation, correlationId]
      .every(v => typeof v === "string" && v.trim())) {
      throw new ConformanceError("EFFECT_IDENTITY_REQUIRED");
    }
    if (!Number.isSafeInteger(generation) || generation <= 0) {
      throw new ConformanceError("INVALID_FENCE_GENERATION");
    }
    const payloadCanonical = canonicalJson(payload);
    const payloadSnapshot = clone(payload);
    const payloadDigest = createHash("sha256").update(canonicalJson(payloadSnapshot)).digest("hex");
    if (payloadCanonical !== canonicalJson(payloadSnapshot)) {
      throw new ConformanceError("PAYLOAD_SNAPSHOT_MISMATCH");
    }
    const effectKey = this.#effectKey(resourceId, idempotencyKey);
    if (this.#unknown.has(effectKey)) {
      throw new ConformanceError("RETRY_BLOCKED_OUTCOME_UNKNOWN");
    }
    const existing = this.#receipts.get(effectKey);
    if (existing) {
      const same = existing.operation === operation &&
        existing.payloadDigest === payloadDigest &&
        existing.generation === generation && existing.ownerId === ownerId &&
        existing.authorityEpoch === authorityEpoch;
      if (!same) throw new ConformanceError("IDEMPOTENCY_KEY_REUSE_CONFLICT");
      return Object.freeze({ ...clone(existing), classification: "DUPLICATE_RECONCILED" });
    }
    if (!this.#recoveryGateOpen) throw new ConformanceError("RESTORE_RECOVERY_GATE_CLOSED");
    if (!this.#dispatchReady.has(resourceId)) {
      throw new ConformanceError("DISPATCH_REQUIRES_CONFIRMED_FENCE");
    }
    const fence = this.#fences.get(this.#fenceKey(resourceId));
    if (!fence || fence.generation !== generation ||
        fence.ownerId !== ownerId || fence.authorityEpoch !== authorityEpoch) {
      throw new ConformanceError("STALE_FENCE_REJECTED_AT_DESTINATION");
    }
    if (fault === "UNKNOWN_BEFORE_COMMIT") {
      this.#unknown.set(effectKey, { input: clone(input), payloadDigest, reason: "NO_COMMIT_EVIDENCE" });
      throw new ConformanceError("OUTCOME_UNKNOWN");
    }
    if (fault !== "NONE" && fault !== "COMMIT_THEN_LOSE_RESPONSE") {
      throw new ConformanceError("UNKNOWN_FAULT_INJECTION");
    }
    const receipt = Object.freeze({
      resourceId, generation, ownerId, authorityEpoch, idempotencyKey,
      operation, payloadDigest, correlationId, terminalState: "COMMITTED",
      payload: payloadSnapshot
    });
    this.#receipts.set(effectKey, receipt);
    if (fault === "COMMIT_THEN_LOSE_RESPONSE") {
      this.#unknown.set(effectKey, { input: clone(input), payloadDigest, reason: "RESPONSE_LOST" });
      throw new ConformanceError("OUTCOME_UNKNOWN");
    }
    return Object.freeze({ ...clone(receipt), classification: "COMMITTED" });
  }

  readback({ resourceId, idempotencyKey, available = true }) {
    if (!available) throw new ConformanceError("AUTHORITATIVE_READBACK_UNAVAILABLE");
    return clone(this.#receipts.get(this.#effectKey(resourceId, idempotencyKey)) ?? null);
  }

  reconcileUnknown({ resourceId, idempotencyKey, readbackAvailable = true }) {
    const key = this.#effectKey(resourceId, idempotencyKey);
    if (!this.#unknown.has(key)) throw new ConformanceError("NO_UNKNOWN_OUTCOME");
    if (!readbackAvailable) return Object.freeze({ classification: "OUTCOME_UNKNOWN" });
    const receipt = this.#receipts.get(key);
    if (!receipt) return Object.freeze({ classification: "OUTCOME_UNKNOWN" });
    this.#unknown.delete(key);
    return Object.freeze({ ...clone(receipt), classification: "COMMITTED_RECONCILED" });
  }

  restoreSnapshot(snapshot) {
    this.#fences = new Map((snapshot?.fences ?? []).map(item => [item.resourceId, clone(item)]));
    this.#receipts = new Map((snapshot?.receipts ?? []).map(item => [
      this.#effectKey(item.resourceId, item.idempotencyKey), clone(item)
    ]));
    this.#unknown = new Map((snapshot?.unknown ?? []).map(([key, value]) => [key, clone(value)]));
    this.#dispatchReady.clear();
    this.#recoveryEpoch = null;
    this.#recoveryGateOpen = false;
  }

  exportSnapshot() {
    return clone({
      fences: [...this.#fences.values()],
      receipts: [...this.#receipts.values()],
      unknown: [...this.#unknown.entries()]
    });
  }

  reconcileRestore({ independentAuthorityVerified, priorOwnersInvalidated, authorityEpoch }) {
    if (this.#recoveryGateOpen) {
      throw new ConformanceError("RESTORE_RECOVERY_NOT_PENDING");
    }
    if (!independentAuthorityVerified || !priorOwnersInvalidated ||
        typeof authorityEpoch !== "string" || !authorityEpoch.trim()) {
      throw new ConformanceError("RESTORE_EPOCH_PROOF_INSUFFICIENT");
    }
    this.#recoveryEpoch = authorityEpoch;
    this.#recoveryGateOpen = true;
    this.#dispatchReady.clear();
    return Object.freeze({ recoveryGate: "OPEN", authorityEpoch });
  }

  currentFence(resourceId) {
    return clone(this.#fences.get(this.#fenceKey(resourceId)) ?? null);
  }
}
