import test from "node:test";
import assert from "node:assert/strict";
import {
  InMemoryReservationModel,
  ConflictError,
  UnknownOutcomeError,
  validateDestinationContract,
  classifyOutcome,
  assertSafeAutomaticRetry
} from "../../src/p0/reference-model.mjs";

test("reservation acquisition rejects a concurrent live owner", () => {
  const model = new InMemoryReservationModel();
  const first = model.acquire("job-1", "worker-a", 1000, 500);
  assert.equal(first.fencingToken, 1);
  assert.throws(() => model.acquire("job-1", "worker-b", 1100, 500), ConflictError);
});

test("expired lease takeover issues a strictly higher fencing token", () => {
  const model = new InMemoryReservationModel();
  const old = model.acquire("job-1", "worker-a", 1000, 500);
  const next = model.acquire("job-1", "worker-b", 1500, 500);
  assert.ok(next.fencingToken > old.fencingToken);
});

test("stale worker is rejected at the simulated protected effect boundary", () => {
  const model = new InMemoryReservationModel();
  const old = model.acquire("job-1", "worker-a", 1000, 100);
  model.acquire("job-1", "worker-b", 1100, 100);
  assert.throws(
    () => model.assertCurrentAtEffectBoundary("job-1", old.fencingToken, 1101),
    /STALE_FENCING_TOKEN_REJECTED_AT_EFFECT_BOUNDARY/
  );
});

test("current fencing token is accepted before lease expiry", () => {
  const model = new InMemoryReservationModel();
  const reservation = model.acquire("job-1", "worker-a", 1000, 500);
  assert.equal(model.assertCurrentAtEffectBoundary("job-1", reservation.fencingToken, 1200), true);
});

test("renewal rejects an expired or superseded reservation", () => {
  const model = new InMemoryReservationModel();
  const old = model.acquire("job-1", "worker-a", 1000, 100);
  model.acquire("job-1", "worker-b", 1100, 100);
  assert.throws(() => model.renew(old, 1101, 100), ConflictError);
});

test("destination contract rejects missing authority and retry semantics", () => {
  assert.throws(() => validateDestinationContract({ destinationId: "crm" }), /DESTINATION_CONTRACT_MISSING/);
});

test("destination contract requires unknown outcomes to block or go to manual review", () => {
  const valid = {
    destinationId: "sandbox-sink",
    operation: "create-record",
    authority: "sandbox-sink ledger",
    commitSemantics: "single atomic record creation",
    idempotencyScope: "destinationId+operation+key",
    readbackAuthority: "sandbox-sink ledger lookup",
    consistencyWindowMs: 1000,
    partialEffectPolicy: "mark PARTIAL_EFFECT and reconcile",
    unknownOutcomePolicy: "BLOCK_AND_RECONCILE",
    retryPolicy: "retry only after CONFIRMED_NO_EFFECT"
  };
  assert.equal(validateDestinationContract(valid).destinationId, "sandbox-sink");
  assert.throws(
    () => validateDestinationContract({ ...valid, unknownOutcomePolicy: "RETRY" }),
    /UNKNOWN_OUTCOME_MUST_BLOCK_AUTOMATIC_RETRY/
  );
});

test("authoritative committed readback confirms commit", () => {
  assert.equal(classifyOutcome({ authoritativeReadback: "COMMITTED" }), "CONFIRMED_COMMITTED");
});

test("explicit authoritative no-effect proof is required for no-effect", () => {
  assert.equal(
    classifyOutcome({ authoritativeReadback: "NO_EFFECT", explicitNoEffectProof: true }),
    "CONFIRMED_NO_EFFECT"
  );
  assert.equal(classifyOutcome({ authoritativeReadback: "NOT_FOUND" }), "OUTCOME_UNKNOWN");
});

test("timeout and transport failure remain unknown, never no-effect", () => {
  assert.equal(classifyOutcome({ timeout: true }), "OUTCOME_UNKNOWN");
  assert.equal(classifyOutcome({ transportError: true }), "OUTCOME_UNKNOWN");
});

test("contradictory evidence and partial effects are not flattened to success", () => {
  assert.equal(classifyOutcome({ contradictory: true }), "CONFLICTING_EVIDENCE");
  assert.equal(classifyOutcome({ partialEffect: true }), "PARTIAL_EFFECT");
});

test("automatic retry is permitted only for confirmed no-effect", () => {
  assert.equal(assertSafeAutomaticRetry("CONFIRMED_NO_EFFECT"), true);
  for (const outcome of ["CONFIRMED_COMMITTED", "PARTIAL_EFFECT", "OUTCOME_UNKNOWN", "CONFLICTING_EVIDENCE"]) {
    assert.throws(() => assertSafeAutomaticRetry(outcome), UnknownOutcomeError);
  }
});
