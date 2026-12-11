import test from "node:test";
import assert from "node:assert/strict";
import {
  LocalDestinationConformanceSimulator, ConformanceError, digestTestPayload
} from "../../src/p0/dynamodb-fencing-conformance-simulator.mjs";

const fence = (generation = 1, ownerId = `owner-${generation}`, authorityEpoch = "epoch-1") => ({
  resourceId: "resource-A", generation, ownerId, authorityEpoch
});
const effect = (overrides = {}) => ({
  ...fence(), idempotencyKey: "key-1", operation: "PUT_PROTECTED_TEST_RECORD",
  correlationId: "corr-1", payload: { value: "safe-test-only" }, ...overrides
});
const ready = (sim, f = fence()) => {
  sim.registerGeneration(f);
  sim.confirmGeneration(f);
};

test("dispatch is blocked until generation registration has authoritative confirmation", () => {
  const sim = new LocalDestinationConformanceSimulator();
  sim.registerGeneration(fence());
  assert.throws(() => sim.executeEffect(effect()), /DISPATCH_REQUIRES_CONFIRMED_FENCE/);
  sim.confirmGeneration(fence());
  assert.equal(sim.executeEffect(effect()).terminalState, "COMMITTED");
});

test("rejects lower generation and same-generation owner/epoch takeover", () => {
  const sim = new LocalDestinationConformanceSimulator();
  ready(sim, fence(12, "owner-12"));
  assert.throws(() => sim.registerGeneration(fence(11, "old-owner")), /GENERATION_REGRESSION/);
  assert.throws(() => sim.registerGeneration(fence(12, "other-owner")), /OWNER_CONFLICT/);
  assert.throws(() => sim.registerGeneration(fence(12, "owner-12", "epoch-2")), /OWNER_CONFLICT/);
});

test("exact same generation owner and epoch registration is idempotent but requires re-confirmation", () => {
  const sim = new LocalDestinationConformanceSimulator();
  ready(sim);
  sim.registerGeneration(fence());
  assert.throws(() => sim.executeEffect(effect()), /DISPATCH_REQUIRES_CONFIRMED_FENCE/);
  sim.confirmGeneration(fence());
  assert.equal(sim.executeEffect(effect()).terminalState, "COMMITTED");
});

test("new generation registration fences stale worker at effect boundary", () => {
  const sim = new LocalDestinationConformanceSimulator();
  ready(sim, fence(11, "owner-11"));
  sim.registerGeneration(fence(12, "owner-12"));
  sim.confirmGeneration(fence(12, "owner-12"));
  assert.throws(() => sim.executeEffect(effect({
    ...fence(11, "owner-11"), idempotencyKey: "stale-key"
  })), /STALE_FENCE_REJECTED_AT_DESTINATION/);
  assert.equal(sim.readback({ resourceId: "resource-A", idempotencyKey: "stale-key" }), null);
});

test("linearization order permits old effect before new fence, then blocks all later old effects", () => {
  const sim = new LocalDestinationConformanceSimulator();
  ready(sim, fence(11, "owner-11"));
  assert.equal(sim.executeEffect(effect({
    ...fence(11, "owner-11"), idempotencyKey: "before-new-fence"
  })).terminalState, "COMMITTED");
  sim.registerGeneration(fence(12, "owner-12"));
  sim.confirmGeneration(fence(12, "owner-12"));
  assert.throws(() => sim.executeEffect(effect({
    ...fence(11, "owner-11"), idempotencyKey: "after-new-fence"
  })), /STALE_FENCE_REJECTED_AT_DESTINATION/);
});

test("same idempotency key and same intent reconciles one durable logical receipt", () => {
  const sim = new LocalDestinationConformanceSimulator();
  ready(sim);
  const first = sim.executeEffect(effect());
  const replay = sim.executeEffect(effect());
  assert.equal(first.terminalState, "COMMITTED");
  assert.equal(replay.classification, "DUPLICATE_RECONCILED");
  assert.equal(sim.readback({ resourceId: "resource-A", idempotencyKey: "key-1" }).payloadDigest,
    digestTestPayload({ value: "safe-test-only" }));
});

test("same idempotency key with changed intent is rejected", () => {
  const sim = new LocalDestinationConformanceSimulator();
  ready(sim);
  sim.executeEffect(effect());
  assert.throws(() => sim.executeEffect(effect({ payload: { value: "changed" } })),
    /IDEMPOTENCY_KEY_REUSE_CONFLICT/);
});

test("lost response after commit is reconciled from receipt without duplicate effect", () => {
  const sim = new LocalDestinationConformanceSimulator();
  ready(sim);
  assert.throws(() => sim.executeEffect(effect(), { fault: "COMMIT_THEN_LOSE_RESPONSE" }),
    /OUTCOME_UNKNOWN/);
  assert.throws(() => sim.executeEffect(effect()), /RETRY_BLOCKED_OUTCOME_UNKNOWN/);
  assert.equal(sim.reconcileUnknown({ resourceId: "resource-A", idempotencyKey: "key-1" })
    .classification, "COMMITTED_RECONCILED");
  assert.equal(sim.executeEffect(effect()).classification, "DUPLICATE_RECONCILED");
});

test("unknown result without receipt remains unknown and blocks blind retry", () => {
  const sim = new LocalDestinationConformanceSimulator();
  ready(sim);
  assert.throws(() => sim.executeEffect(effect(), { fault: "UNKNOWN_BEFORE_COMMIT" }),
    /OUTCOME_UNKNOWN/);
  assert.equal(sim.reconcileUnknown({
    resourceId: "resource-A", idempotencyKey: "key-1", readbackAvailable: false
  }).classification, "OUTCOME_UNKNOWN");
  assert.equal(sim.reconcileUnknown({
    resourceId: "resource-A", idempotencyKey: "key-1"
  }).classification, "OUTCOME_UNKNOWN");
  assert.throws(() => sim.executeEffect(effect()), /RETRY_BLOCKED_OUTCOME_UNKNOWN/);
});

test("unavailable authoritative readback is never reported as success", () => {
  const sim = new LocalDestinationConformanceSimulator();
  ready(sim);
  sim.executeEffect(effect());
  assert.throws(() => sim.readback({
    resourceId: "resource-A", idempotencyKey: "key-1", available: false
  }), /AUTHORITATIVE_READBACK_UNAVAILABLE/);
});

test("restored snapshot remains fail-closed until independent epoch and owner invalidation proof", () => {
  const source = new LocalDestinationConformanceSimulator();
  ready(source, fence(15, "owner-15", "epoch-5"));
  const snapshot = source.exportSnapshot();
  const restored = new LocalDestinationConformanceSimulator();
  restored.restoreSnapshot(snapshot);
  assert.throws(() => restored.registerGeneration(fence(16, "owner-16", "epoch-6")),
    /RESTORE_RECOVERY_GATE_CLOSED/);
  assert.throws(() => restored.reconcileRestore({
    independentAuthorityVerified: false, priorOwnersInvalidated: true, authorityEpoch: "epoch-6"
  }), /RESTORE_EPOCH_PROOF_INSUFFICIENT/);
  restored.reconcileRestore({
    independentAuthorityVerified: true, priorOwnersInvalidated: true, authorityEpoch: "epoch-6"
  });
  ready(restored, fence(16, "owner-16", "epoch-6"));
  assert.equal(restored.currentFence("resource-A").generation, 16);
});

test("simulator explicitly remains local-only and does not masquerade as a provider adapter", () => {
  const sim = new LocalDestinationConformanceSimulator();
  assert.equal(typeof sim.executeEffect, "function");
  assert.equal(typeof sim.send, "undefined");
  assert.equal(typeof sim.connect, "undefined");
  assert.equal(typeof sim.createTable, "undefined");
  assert.equal(new ConformanceError("X").code, "X");
});


test("canonical payload hashing rejects values outside the strict JSON data model", () => {
  const cyclic = {};
  cyclic.self = cyclic;
  const sparse = [];
  sparse.length = 1;
  for (const value of [
    new Date(), new Map([["x", 1]]), new Set([1]), NaN, Infinity,
    sparse, 1n, undefined, cyclic
  ]) {
    assert.throws(() => digestTestPayload(value),
      error => error.code === "PAYLOAD_NOT_CANONICAL_JSON");
  }
});

test("restore recovery binds all subsequent fence registrations to the approved new epoch", () => {
  const source = new LocalDestinationConformanceSimulator();
  ready(source, fence(15, "owner-15", "epoch-5"));
  const restored = new LocalDestinationConformanceSimulator();
  restored.restoreSnapshot(source.exportSnapshot());
  restored.reconcileRestore({
    independentAuthorityVerified: true, priorOwnersInvalidated: true, authorityEpoch: "epoch-6"
  });
  assert.throws(() => restored.registerGeneration(fence(16, "owner-16", "epoch-5")),
    /RESTORE_AUTHORITY_EPOCH_MISMATCH/);
  ready(restored, fence(16, "owner-16", "epoch-6"));
  assert.equal(restored.currentFence("resource-A").authorityEpoch, "epoch-6");
});


test("canonical payload hashing rejects hidden, accessor, and custom array properties", () => {
  const hidden = {};
  Object.defineProperty(hidden, "secret", { value: "hidden", enumerable: false });
  const accessor = {};
  Object.defineProperty(accessor, "value", {
    enumerable: true, get() { throw new Error("getter must not execute"); }
  });
  const accessorArray = [];
  Object.defineProperty(accessorArray, "0", {
    enumerable: true, configurable: true, get() { throw new Error("getter must not execute"); }
  });
  accessorArray.length = 1;
  const customArray = [];
  customArray["4294967295"] = "not-an-array-index";
  for (const value of [hidden, accessor, accessorArray, customArray]) {
    assert.throws(() => digestTestPayload(value),
      error => error.code === "PAYLOAD_NOT_CANONICAL_JSON");
  }
});


test("restore preserves unresolved unknown outcomes and continues to block blind retry", () => {
  const source = new LocalDestinationConformanceSimulator();
  ready(source);
  assert.throws(() => source.executeEffect(effect(), { fault: "UNKNOWN_BEFORE_COMMIT" }),
    /OUTCOME_UNKNOWN/);
  const restored = new LocalDestinationConformanceSimulator();
  restored.restoreSnapshot(source.exportSnapshot());
  restored.reconcileRestore({
    independentAuthorityVerified: true, priorOwnersInvalidated: true, authorityEpoch: "epoch-2"
  });
  assert.equal(restored.reconcileUnknown({
    resourceId: "resource-A", idempotencyKey: "key-1"
  }).classification, "OUTCOME_UNKNOWN");
  assert.throws(() => restored.executeEffect(effect({
    ...fence(2, "owner-2", "epoch-2")
  })), /RETRY_BLOCKED_OUTCOME_UNKNOWN/);
});
