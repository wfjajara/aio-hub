import test from "node:test";
import assert from "node:assert/strict";
import { recoverUnknownDispatchAttempt } from "../../src/p0/provider-neutral-recovery-worker.mjs";

const sha="c".repeat(64);
const attempt={attempt_id:"attempt-persisted-1",state:"UNKNOWN",outbox_id:"outbox-1",
  destination_id:"destination-1",operation:"upsert",idempotency_key:"idem-1",
  payload_sha256:sha,payload:{record:"x"},contract_id:"contract-1",
  contract_version:"1",contract_sha256:"d".repeat(64),fencing_generation:"9",authority_epoch:"epoch-1"};
const fakeAdapter=(overrides={})=>({
  destinationId:"destination-1",operation:"upsert",
  execute:async()=>{throw new Error("recovery must never execute");},
  readback:async()=>({outcome:"COMMITTED",reference:"provider-readback-1"}),
  verifyEvidence:async row=>({verified:true,outcome:row.outcome,authorityId:"fake-authority",
    reference:row.reference,sha256:sha}),...overrides
});
const coordination=(overrides={})=>{
  const calls=[];
  return {calls,
    getDispatchAttemptForRecovery:async input=>{calls.push(["load",input]);return attempt;},
    acquireRecoveryOwnership:async input=>{calls.push(["acquire",input]);return {
      recoveryId:"recovery-1",generation:3,state:"ACTIVE"};},
    assertRecoveryOwnershipCurrent:async input=>{calls.push(["assert",input]);return {current:true};},
    verifyDispatchOutcome:async input=>{calls.push(["finalize",input]);return {
      verified:true,terminalTransitionApplied:true,retryAllowed:input.outcome==="NO_EFFECT"};},
    releaseRecoveryOwnership:async input=>{calls.push(["release",input]);return {state:"RELEASED"};},
    ...overrides
  };
};
const run=(db,fake=fakeAdapter())=>recoverUnknownDispatchAttempt({
  coordination:db,attemptId:attempt.attempt_id,authorityEpoch:"epoch-1",
  reconcilerId:"fresh-process-reconciler",authorizationRef:"approved-recovery-role",
  leaseMs:5000,adapter:fake
});

test("fresh recovery worker resumes persisted UNKNOWN using readback only",async()=>{
  const db=coordination();let executeCalls=0,readbackCalls=0;
  const fake=fakeAdapter({
    execute:async()=>{executeCalls++;throw new Error("must not execute");},
    readback:async input=>{readbackCalls++;assert.equal(input.executionReference,null);
      assert.equal(input.idempotencyKey,"idem-1");assert.equal(input.attemptId,attempt.attempt_id);
      return {outcome:"COMMITTED",reference:"provider-readback-1"};}
  });
  const result=await run(db,fake);
  assert.equal(result.state,"COMMITTED");assert.equal(result.retryAllowed,false);
  assert.equal(result.recoveryGeneration,3);assert.equal(result.recoveryLeaseReleased,true);
  assert.equal(executeCalls,0);assert.equal(readbackCalls,1);
  assert.deepEqual(db.calls.map(x=>x[0]),["load","acquire","assert","finalize","release"]);
});

test("inconclusive readback remains UNKNOWN and keeps retry blocked",async()=>{
  const db=coordination();let released=false;
  const result=await run(db,fakeAdapter({readback:async()=>({outcome:"UNKNOWN",reference:"uncertain"})}));
  assert.equal(result.state,"UNKNOWN");assert.equal(result.retryAllowed,false);
  assert.equal(db.calls.some(x=>x[0]==="finalize"),false);
  assert.equal(db.calls.some(x=>x[0]==="release"),false);
});

test("lost recovery ownership prevents readback and finalization",async()=>{
  const db=coordination({assertRecoveryOwnershipCurrent:async()=>{throw new Error("lease lost");}});
  const result=await run(db);
  assert.equal(result.state,"UNKNOWN");assert.equal(result.retryAllowed,false);
  assert.equal(db.calls.some(x=>x[0]==="finalize"),false);
});

test("fresh reconciler cannot recover an attempt from a different authority epoch",async()=>{
  const db=coordination({getDispatchAttemptForRecovery:async()=>({...attempt,authority_epoch:"old-epoch"})});
  await assert.rejects(()=>run(db),/BINDING_MISMATCH/);
  assert.equal(db.calls.some(x=>x[0]==="acquire"),false);
});

test("invalid evidence leaves attempt UNKNOWN and does not release ownership",async()=>{
  const db=coordination();
  const result=await run(db,fakeAdapter({verifyEvidence:async()=>({verified:false})}));
  assert.equal(result.state,"UNKNOWN");assert.equal(result.retryAllowed,false);
  assert.equal(db.calls.some(x=>x[0]==="finalize"),false);
  assert.equal(db.calls.some(x=>x[0]==="release"),false);
});
