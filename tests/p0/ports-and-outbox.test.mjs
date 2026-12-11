import test from "node:test";
import assert from "node:assert/strict";
import { ConflictError } from "../../src/p0/reference-model.mjs";
import {
  makeIdempotencyKey, assertExecutionEnvelope, OutboxReference, REQUIRED_ADAPTER_METHODS
} from "../../src/p0/ports-and-outbox.mjs";

test("idempotency key is deterministic and scoped by tenant and operation", () => {
  const a = makeIdempotencyKey({ tenantId:"t1", operation:"create", commandId:"c1" });
  assert.equal(a, "t1:create:c1");
  assert.notEqual(a, makeIdempotencyKey({ tenantId:"t2", operation:"create", commandId:"c1" }));
  assert.notEqual(a, makeIdempotencyKey({ tenantId:"t1", operation:"update", commandId:"c1" }));
});

test("idempotency key rejects missing components", () => {
  assert.throws(() => makeIdempotencyKey({ tenantId:"t1", operation:"create" }), /IDEMPOTENCY_KEY_MISSING_PART/);
});

test("execution envelope requires authorization reference and fencing token", () => {
  assert.throws(() => assertExecutionEnvelope({ commandId:"c1" }), /EXECUTION_ENVELOPE_MISSING/);
  assert.throws(() => assertExecutionEnvelope({
    commandId:"c1", tenantId:"t1", operation:"create", resourceId:"r1",
    ownerId:"w1", fencingToken:0, idempotencyKey:"k1", authorizationRef:"auth1"
  }), /INVALID_FENCING_TOKEN/);
});

test("execution envelope validates and freezes complete input", () => {
  const e = assertExecutionEnvelope({
    commandId:"c1", tenantId:"t1", operation:"create", resourceId:"r1",
    ownerId:"w1", fencingToken:1, idempotencyKey:"k1", authorizationRef:"auth1"
  });
  assert.equal(e.fencingToken, 1);
  assert.equal(Object.isFrozen(e), true);
});

test("outbox enqueue is idempotent for the same intent", () => {
  const outbox = new OutboxReference();
  const input = { id:"o1", idempotencyKey:"k1", payloadDigest:"d1", destinationId:"dest1", operation:"create" };
  assert.deepEqual(outbox.enqueue(input), outbox.enqueue(input));
});

test("outbox rejects idempotency key reuse for a different payload", () => {
  const outbox = new OutboxReference();
  outbox.enqueue({ id:"o1", idempotencyKey:"k1", payloadDigest:"d1", destinationId:"dest1", operation:"create" });
  assert.throws(() => outbox.enqueue({
    id:"o2", idempotencyKey:"k1", payloadDigest:"d2", destinationId:"dest1", operation:"create"
  }), ConflictError);
});

test("outbox enforces legal dispatch and reconciliation transitions", () => {
  const outbox = new OutboxReference();
  outbox.enqueue({ id:"o1", idempotencyKey:"k1", payloadDigest:"d1", destinationId:"dest1", operation:"create" });
  outbox.transition("k1", "CLAIMED");
  outbox.transition("k1", "DISPATCHING");
  outbox.transition("k1", "RECONCILING");
  outbox.recordOutcome("k1", "OUTCOME_UNKNOWN", { timeout: true });
  assert.equal(outbox.get("k1").state, "UNKNOWN");
  assert.throws(() => outbox.transition("k1", "DISPATCHING"), /INVALID_OUTBOX_TRANSITION/);
});

test("unknown and partial outcomes block retry pending reconciliation", () => {
  const outbox = new OutboxReference();
  outbox.enqueue({ id:"o1", idempotencyKey:"k1", payloadDigest:"d1", destinationId:"dest1", operation:"create" });
  outbox.transition("k1", "CLAIMED");
  outbox.transition("k1", "DISPATCHING");
  outbox.recordOutcome("k1", "PARTIAL_EFFECT", { partialEffect: true });
  assert.throws(() => outbox.assertRetryable("k1"), /RETRY_BLOCKED/);
});

test("retry is allowed only after confirmed no-effect evidence", () => {
  const outbox = new OutboxReference();
  outbox.enqueue({ id:"o1", idempotencyKey:"k1", payloadDigest:"d1", destinationId:"dest1", operation:"create" });
  outbox.transition("k1", "CLAIMED");
  outbox.transition("k1", "DISPATCHING");
  outbox.transition("k1", "RECONCILING");
  outbox.recordOutcome("k1", "CONFIRMED_NO_EFFECT", { authoritativeReadback: "NO_EFFECT", explicitNoEffectProof: true });
  assert.equal(outbox.assertRetryable("k1"), true);
});

test("terminal committed state cannot be dispatched again", () => {
  const outbox = new OutboxReference();
  outbox.enqueue({ id:"o1", idempotencyKey:"k1", payloadDigest:"d1", destinationId:"dest1", operation:"create" });
  outbox.transition("k1", "CLAIMED");
  outbox.transition("k1", "DISPATCHING");
  outbox.recordOutcome("k1", "CONFIRMED_COMMITTED", { authoritativeReadback: "COMMITTED" });
  assert.throws(() => outbox.transition("k1", "DISPATCHING"), /INVALID_OUTBOX_TRANSITION/);
});

test("adapter contract requires explicit persistence and readback operations", () => {
  assert.deepEqual(REQUIRED_ADAPTER_METHODS, [
    "reserve", "renew", "insertOutbox", "claimOutbox",
    "commitDispatchAndOutboxResult", "readAuthoritativeOutcome"
  ]);
});

test("confirmed no-effect can be requeued and dispatched as a new attempt", () => {
  const outbox = new OutboxReference();
  outbox.enqueue({ id:"o1", idempotencyKey:"k1", payloadDigest:"d1", destinationId:"dest1", operation:"create" });
  outbox.transition("k1", "CLAIMED");
  outbox.transition("k1", "DISPATCHING");
  outbox.transition("k1", "RECONCILING");
  outbox.recordOutcome("k1", "CONFIRMED_NO_EFFECT", { authoritativeReadback: "NO_EFFECT", explicitNoEffectProof: true });
  const requeued = outbox.requeueAfterConfirmedNoEffect("k1");
  assert.equal(requeued.state, "PENDING");
  outbox.transition("k1", "CLAIMED");
  const secondAttempt = outbox.transition("k1", "DISPATCHING");
  assert.equal(secondAttempt.attempts, 2);
});


test("outbox refuses outcome labels without matching evidence", () => {
  const outbox = new OutboxReference();
  outbox.enqueue({ id:"o1", idempotencyKey:"k1", payloadDigest:"d1", destinationId:"dest1", operation:"create" });
  outbox.transition("k1", "CLAIMED");
  outbox.transition("k1", "DISPATCHING");
  assert.throws(() => outbox.recordOutcome("k1", "CONFIRMED_NO_EFFECT"), /EVIDENCE_REQUIRED/);
  assert.throws(() => outbox.recordOutcome("k1", "CONFIRMED_NO_EFFECT", { timeout: true }), /OUTCOME_EVIDENCE_MISMATCH/);
  assert.equal(outbox.get("k1").state, "DISPATCHING");
});

test("unknown outcome cannot be requeued even through retry helper", () => {
  const outbox = new OutboxReference();
  outbox.enqueue({ id:"o1", idempotencyKey:"k1", payloadDigest:"d1", destinationId:"dest1", operation:"create" });
  outbox.transition("k1", "CLAIMED");
  outbox.transition("k1", "DISPATCHING");
  outbox.recordOutcome("k1", "OUTCOME_UNKNOWN", { timeout: true });
  assert.throws(() => outbox.requeueAfterConfirmedNoEffect("k1"), /RETRY_BLOCKED/);
});
