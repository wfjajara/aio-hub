import test from "node:test";
import assert from "node:assert/strict";
import { ConflictError } from "../../src/p0/reference-model.mjs";
import {
  InMemoryProtectedDestination, digestDestinationPayload
} from "../../src/p0/protected-destination-sandbox.mjs";

const envelope = (overrides = {}) => {
  const payload = { value: "current" };
  return {
    resourceId: "resource-1", fencingToken: 7, idempotencyKey: "k-7",
    payloadDigest: digestDestinationPayload(payload), operation: "create",
    payload, ...overrides
  };
};

test("protected destination rejects stale worker after a higher fence is accepted", () => {
  const destination = new InMemoryProtectedDestination();
  destination.acceptFence("resource-1", 1);
  destination.acceptFence("resource-1", 2);
  const stale = envelope({fencingToken:1,idempotencyKey:"k-old",payload:{value:"stale"}});
  stale.payloadDigest = digestDestinationPayload(stale.payload);
  assert.throws(() => destination.applyEffect(stale),
    /STALE_FENCING_TOKEN_REJECTED_AT_EFFECT_BOUNDARY/);
  assert.equal(destination.readEffect("k-old"), null);
});

test("protected destination accepts current fence and exposes authoritative in-memory readback", () => {
  const destination = new InMemoryProtectedDestination();
  destination.acceptFence("resource-1", 7);
  const input = envelope();
  const result = destination.applyEffect(input);
  assert.equal(result.committed, true);
  assert.equal(destination.readEffect("k-7").payload.value, "current");
});

test("same idempotency key and intent returns one logical effect", () => {
  const destination = new InMemoryProtectedDestination();
  destination.acceptFence("resource-1", 3);
  const payload = { value: "same" };
  const input = {
    resourceId: "resource-1", fencingToken: 3, idempotencyKey: "k-3",
    payloadDigest: digestDestinationPayload(payload), operation: "create", payload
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
  const payload = { value: "original" };
  destination.applyEffect({
    resourceId: "resource-1", fencingToken: 3, idempotencyKey: "k-3",
    payloadDigest: digestDestinationPayload(payload), operation: "create", payload
  });
  const changed = { value: "changed" };
  assert.throws(() => destination.applyEffect({
    resourceId: "resource-1", fencingToken: 3, idempotencyKey: "k-3",
    payloadDigest: digestDestinationPayload(changed), operation: "create", payload: changed
  }), ConflictError);
});

test("destination rejects fencing token regression", () => {
  const destination = new InMemoryProtectedDestination();
  destination.acceptFence("resource-1", 8);
  assert.throws(() => destination.acceptFence("resource-1", 7), /FENCING_TOKEN_REGRESSION/);
});

test("destination refuses effect without a previously accepted fence", () => {
  const destination = new InMemoryProtectedDestination();
  assert.throws(() => destination.applyEffect(envelope({fencingToken:1})),
    /STALE_FENCING_TOKEN_REJECTED_AT_EFFECT_BOUNDARY/);
});

test("destination recomputes payload digest and rejects a forged digest before writing", () => {
  const destination = new InMemoryProtectedDestination();
  destination.acceptFence("resource-1", 7);
  const forged = envelope({payloadDigest:"a".repeat(64)});
  assert.throws(() => destination.applyEffect(forged), /DESTINATION_PAYLOAD_DIGEST_MISMATCH/);
  assert.equal(destination.readEffect("k-7"), null);
});

test("canonical payload digest is stable across object key order", () => {
  assert.equal(
    digestDestinationPayload({a:1,b:{x:2,y:3}}),
    digestDestinationPayload({b:{y:3,x:2},a:1})
  );
});

test("stored effect is isolated from caller mutation and readback mutation", () => {
  const destination = new InMemoryProtectedDestination();
  destination.acceptFence("resource-1", 9);
  const payload = { nested: { value: "immutable" } };
  const input = {
    resourceId: "resource-1", fencingToken: 9, idempotencyKey: "k-9",
    payloadDigest: digestDestinationPayload(payload), operation: "create", payload
  };
  destination.applyEffect(input);
  payload.nested.value = "caller-mutated";
  const readback = destination.readEffect("k-9");
  assert.equal(readback.payload.nested.value, "immutable");
  assert.throws(() => { readback.payload.nested.value = "readback-mutated"; }, TypeError);
  assert.equal(destination.readEffect("k-9").payload.nested.value, "immutable");
});
