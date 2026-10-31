import test from "node:test";
import assert from "node:assert/strict";
import { dispatchClaimedOutboxItem } from "../../src/p0/provider-neutral-worker.mjs";

const digest = "a".repeat(64);
const claimed = {
  outbox_id:"outbox-1",command_id:"command-1",destination_id:"dest-1",
  operation:"write-record",idempotency_key:"tenant:write:command-1",
  payload_sha256:digest,payload:{value:1},contract_id:"contract-1",
  contract_version:"1",contract_sha256:"b".repeat(64),
  state:"CLAIMED",claim_owner:"worker-1"
};
const authority = {scopeId:"scope-1",ownerId:"owner-1",authorityEpoch:"epoch-1",fencingGeneration:7};
const recovery = {reconcilerId:"worker-1",authorizationRef:"test-authorized-reconciler",leaseMs:1000};
const adapter = (overrides={}) => ({
  providerId:"fake-provider",destinationId:"dest-1",operation:"write-record",
  enforcementMode:"DESTINATION_FENCING",supportsIdempotency:true,
  execute:async()=>({reference:"fake-exec-1"}),
  readback:async()=>({outcome:"COMMITTED",reference:"fake-readback-1"}),
  verifyEvidence:async r=>({verified:true,outcome:r.outcome,authorityId:"fake-authority",reference:r.reference,sha256:digest}),
  ...overrides
});
function coordination(overrides={}) {
  const events=[];
  return {
    events,
    lockDispatchForContract:async input=>{
      events.push(["gate",input]);
      return {authorized:true,attemptId:"attempt-1",destinationId:"dest-1",operation:"write-record",fencingMode:"NATIVE_FENCING"};
    },
    markDispatchAttemptUnknown:async input=>{events.push(["unknown",input]);return {state:"UNKNOWN"};},
    acquireRecoveryOwnership:async input=>{
      events.push(["recover",input]);
      return {recoveryId:"recovery-1",generation:1,state:"ACTIVE"};
    },
    verifyDispatchOutcome:async input=>{
      events.push(["finalize",input]);
      return {verified:true,terminalTransitionApplied:true,retryAllowed:input.outcome==="NO_EFFECT"};
    },
    releaseRecoveryOwnership:async input=>{
      events.push(["release",input]);
      return {state:"RELEASED"};
    },
    ...overrides
  };
}
const run=(db, fake=adapter(), overrides={})=>dispatchClaimedOutboxItem({
  coordination:db,claimed,authority,workerId:"worker-1",adapter:fake,recovery,...overrides
});

test("worker gates, persists UNKNOWN, acquires recovery ownership and finalizes only after readback",async()=>{
  const db=coordination(),order=[];
  const fake=adapter({
    execute:async()=>{order.push("execute");return {reference:"exec-1"};},
    readback:async()=>{order.push("readback");return {outcome:"COMMITTED",reference:"readback-1"};},
    verifyEvidence:async r=>{order.push("verify");return {verified:true,outcome:r.outcome,authorityId:"fake-authority",reference:r.reference,sha256:digest};}
  });
  const result=await run(db,fake);
  assert.equal(result.state,"COMMITTED");
  assert.equal(result.recoveryLeaseReleased,true);
  assert.deepEqual(order,["execute","readback","verify"]);
  assert.deepEqual(db.events.map(([name])=>name),["gate","unknown","recover","finalize","release"]);
  const finalization=db.events.find(([name])=>name==="finalize")[1];
  assert.deepEqual(finalization.recoveryOwnership,{recoveryId:"recovery-1",reconcilerId:"worker-1",generation:1,authorityEpoch:"epoch-1"});
});

test("ambiguous execute error is reconciled by idempotency key and never blindly retried",async()=>{
  const db=coordination();
  const fake=adapter({
    execute:async()=>{throw new Error("connection lost after request");},
    readback:async input=>{
      assert.equal(input.executionReference,null);
      assert.equal(input.idempotencyKey,claimed.idempotency_key);
      return {outcome:"UNKNOWN",reference:"readback-unknown"};
    }
  });
  const result=await run(db,fake);
  assert.equal(result.state,"UNKNOWN");
  assert.equal(result.retryAllowed,false);
  assert.equal(db.events.some(([name])=>name==="finalize"),false);
  assert.equal(db.events.some(([name])=>name==="release"),false);
});

test("unverified readback remains UNKNOWN and recovery ownership is not released",async()=>{
  const db=coordination();
  const result=await run(db,adapter({verifyEvidence:async()=>({verified:false})}));
  assert.equal(result.state,"UNKNOWN");
  assert.equal(result.retryAllowed,false);
  assert.equal(db.events.some(([name])=>name==="finalize"),false);
  assert.equal(db.events.some(([name])=>name==="release"),false);
});

test("durable contract gate runs before any adapter call",async()=>{
  const db=coordination({lockDispatchForContract:async()=>{throw new Error("stale fencing token");}});
  let executed=false;
  await assert.rejects(()=>run(db,adapter({execute:async()=>{executed=true;}})),/stale fencing token/);
  assert.equal(executed,false);
});

test("rejects wrong worker claim, target mismatch and manual-only adapter",async()=>{
  const db=coordination();
  await assert.rejects(()=>dispatchClaimedOutboxItem({
    coordination:db,claimed:{...claimed,claim_owner:"other"},authority,workerId:"worker-1",adapter:adapter(),recovery
  }),/CLAIM_NOT_OWNED/);
  await assert.rejects(()=>run(db,adapter({destinationId:"other"})),/TARGET_MISMATCH/);
  await assert.rejects(()=>run(db,adapter({enforcementMode:"MANUAL_ONLY"})),/AUTONOMOUS_DISPATCH_BLOCKED/);
});

test("failure to persist UNKNOWN never acquires recovery ownership or reads back",async()=>{
  const db=coordination({markDispatchAttemptUnknown:async()=>{throw new Error("db unavailable");}});
  let readback=false;
  const result=await run(db,adapter({readback:async()=>{readback=true;}}));
  assert.equal(result.state,"UNKNOWN");
  assert.equal(result.retryAllowed,false);
  assert.equal(readback,false);
  assert.equal(db.events.some(([name])=>name==="recover"),false);
});

test("adapter enforcement must match the persisted destination contract mode",async()=>{
  const db=coordination({lockDispatchForContract:async()=>({
    authorized:true,attemptId:"attempt-1",destinationId:"dest-1",
    operation:"write-record",fencingMode:"IDEMPOTENCY_AND_READBACK"
  })});
  let executed=false;
  await assert.rejects(()=>run(db,adapter({execute:async()=>{executed=true;}})),/ENFORCEMENT_CONTRACT_MISMATCH/);
  assert.equal(executed,false);
});

test("recovery lease acquisition failure blocks provider readback",async()=>{
  const db=coordination({acquireRecoveryOwnership:async()=>{throw new Error("another reconciler owns live lease");}});
  let readback=false;
  const result=await run(db,adapter({readback:async()=>{readback=true;}}));
  assert.equal(result.state,"UNKNOWN");
  assert.equal(result.retryAllowed,false);
  assert.equal(result.reason,"DURABLE_RECOVERY_OWNERSHIP_NOT_ACQUIRED");
  assert.equal(readback,false);
});

test("lost or superseded recovery lease prevents finalization",async()=>{
  const db=coordination({verifyDispatchOutcome:async()=>{throw new Error("RECOVERY_OWNERSHIP_NOT_CURRENT");}});
  const result=await run(db);
  assert.equal(result.state,"UNKNOWN");
  assert.equal(result.retryAllowed,false);
  assert.equal(db.events.some(([name])=>name==="release"),false);
});

test("recovery actor must be the executing worker identity",async()=>{
  const db=coordination();
  await assert.rejects(()=>run(db,adapter(),{recovery:{...recovery,reconcilerId:"different-actor"}}),/RECOVERY_ACTOR_MISMATCH/);
});
