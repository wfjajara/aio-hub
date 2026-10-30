import test from "node:test";
import assert from "node:assert/strict";
import { ConflictError } from "../../src/p0/reference-model.mjs";
import { InMemoryProtectedDestination } from "../../src/p0/protected-destination-sandbox.mjs";

test("protected destination rejects stale worker after a higher fence is accepted", () => {
  const destination = new InMemoryProtectedDestination();
  destination.acceptFence("resource-1", 1);
  destination.acceptFence("resource-1", 2);
  assert.throws(() => destination.applyEffect({
    resourceId: "resource-1", fencingToken: 1, idempotencyKey: "k-old",
    payloadDigest: "digest-old", operation: "create", payload: { value: "stale" }
  }), /STALE_FENCING_TOKEN_REJECTED_AT_EFFECT_BOUNDARY/);
  assert.equal(destination.readEffect("k-old"), null);
});

test("protected destination accepts current fence and exposes authoritative readback", () => {
  const destination = new InMemoryProtectedDestination();
  destination.acceptFence("resource-1", 7);
  const result = destination.applyEffect({
    resourceId: "resource-1", fencingToken: 7, idempotencyKey: "k-7",
    payloadDigest: "digest-7", operation: "create", payload: { value: "current" }
  });
  assert.equal(result.committed, true);
  assert.equal(destination.readEffect("k-7").payload.value, "current");
});

test("same idempotency key and intent returns one logical effect", () => {
  const destination = new InMemoryProtectedDestination();
  destination.acceptFence("resource-1", 3);
  const input = {
    resourceId: "resource-1", fencingToken: 3, idempotencyKey: "k-3",
    payloadDigest: "digest-3", operation: "create", payload: { value: "same" }
  };
  const first = destination.applyEffect(input);
  const second = destination.applyEffect(input);
  assert.equal(first.duplicate, false);
  assert.equal(second.duplicate, true);
  assert.equal(destination.readEffect("k-3").committed, true);
});

test("same idempotency key with changed intent is a hard conflict", () => {
  const destination = new InMemoryProtectedDestination();
  destination.acceptFence("resource-1", 3);
  destination.applyEffect({
    resourceId: "resource-1", fencingToken: 3, idempotencyKey: "k-3",
    payloadDigest: "digest-3", operation: "create", payload: { value: "original" }
  });
  assert.throws(() => destination.applyEffect({
    resourceId: "resource-1", fencingToken: 3, idempotencyKey: "k-3",
    payloadDigest: "digest-different", operation: "create", payload: { value: "changed" }
  }), ConflictError);
});

test("destination rejects fencing token regression", () => {
  const destination = new InMemoryProtectedDestination();
  destination.acceptFence("resource-1", 8);
  assert.throws(() => destination.acceptFence("resource-1", 7), /FENCING_TOKEN_REGRESSION/);
});

test("destination refuses effect without a previously accepted fence", () => {
  const destination = new InMemoryProtectedDestination();
  assert.throws(() => destination.applyEffect({
    resourceId: "resource-1", fencingToken: 1, idempotencyKey: "k-1",
    payloadDigest: "digest-1", operation: "create", payload: {}
  }), /STALE_FENCING_TOKEN_REJECTED_AT_EFFECT_BOUNDARY/);
});
