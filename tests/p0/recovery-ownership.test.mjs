import test from "node:test";
import assert from "node:assert/strict";
import {
  acquireRecoveryOwnership,
  assertRecoveryOwnershipCurrent,
  releaseRecoveryOwnership
} from "../../src/p0/recovery-ownership.mjs";

const base = {
  recoveryId: "recovery-1",
  attemptId: "attempt-1",
  reconcilerId: "reconciler-A",
  authorityEpoch: "epoch-1",
  currentAuthorityEpoch: "epoch-1",
  attemptState: "RECONCILING",
  authorized: true,
  leaseMs: 1000
};

test("authorized reconciler acquires generation one", () => {
  const lease = acquireRecoveryOwnership(null, base, 100);
  assert.equal(lease.generation, 1);
  assert.equal(lease.leaseUntil, 1100);
  assert.equal(assertRecoveryOwnershipCurrent(lease, {
    ...base, generation: 1
  }, 101), true);
});

test("live recovery lease excludes a competing reconciler", () => {
  const lease = acquireRecoveryOwnership(null, base, 100);
  assert.throws(
    () => acquireRecoveryOwnership(lease, {...base, recoveryId:"recovery-2",reconcilerId:"reconciler-B"}, 200),
    /RECOVERY_OWNERSHIP_ATTEMPT_MISMATCH/
  );
  assert.throws(
    () => acquireRecoveryOwnership(lease, {...base,reconcilerId:"reconciler-B"}, 200),
    /RECOVERY_OWNED_BY_LIVE_RECONCILER/
  );
});

test("expired lease can be taken over only with a higher generation", () => {
  const first = acquireRecoveryOwnership(null, base, 100);
  const takeover = acquireRecoveryOwnership(first, {
    ...base, recoveryId:"recovery-2", reconcilerId:"reconciler-B"
  }, 1100);
  assert.equal(takeover.generation, 2);
  assert.equal(takeover.reconcilerId, "reconciler-B");
  assert.throws(() => assertRecoveryOwnershipCurrent(first, {
    ...base, generation:1
  }, 1101), /RECOVERY_OWNERSHIP_NOT_CURRENT/);
});

test("authority loss or untrusted identity fails closed", () => {
  assert.throws(
    () => acquireRecoveryOwnership(null, {...base,authorized:false}, 100),
    /RECONCILER_NOT_AUTHORIZED/
  );
  assert.throws(
    () => acquireRecoveryOwnership(null, {...base,currentAuthorityEpoch:"old-epoch"}, 100),
    /RECOVERY_AUTHORITY_EPOCH_NOT_CURRENT/
  );
  const lease = acquireRecoveryOwnership(null, base, 100);
  assert.throws(() => assertRecoveryOwnershipCurrent(lease, {
    ...base, generation:1, currentAuthorityEpoch:"old-epoch"
  }, 101), /RECOVERY_OWNERSHIP_NOT_CURRENT/);
});

test("ownership cannot be released before a terminal attempt outcome", () => {
  const lease = acquireRecoveryOwnership(null, base, 100);
  assert.throws(() => releaseRecoveryOwnership(lease, {
    recoveryId:lease.recoveryId,reconcilerId:lease.reconcilerId,
    generation:lease.generation,attemptState:"RECONCILING"
  }), /RECOVERY_CANNOT_RELEASE_BEFORE_TERMINAL_OUTCOME/);
  const released = releaseRecoveryOwnership(lease, {
    recoveryId:lease.recoveryId,reconcilerId:lease.reconcilerId,
    generation:lease.generation,attemptState:"NO_EFFECT"
  });
  assert.equal(released.state,"RELEASED");
});
