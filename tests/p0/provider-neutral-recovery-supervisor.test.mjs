import test from "node:test";
import assert from "node:assert/strict";
import { runRecoverySupervisor } from "../../src/p0/provider-neutral-recovery-supervisor.mjs";
const sha="e".repeat(64);
const mkAttempt=(id,state="UNKNOWN")=>({attempt_id:id,state,authority_epoch:"epoch-1"});
const fakeAdapter=(id)=>({destinationId:"destination-1",operation:"upsert",
 execute:async()=>{throw new Error("supervisor must never execute");},
 readback:async()=>({outcome:"COMMITTED",reference:`readback-${id}`}),
 verifyEvidence:async row=>({verified:true,outcome:row.outcome,authorityId:"fake-authority",
 reference:row.reference,sha256:sha})});
const makeCoord=(candidates)=>({
 listRecoverableDispatchAttempts:async ({authorityEpoch,limit})=>{
  assert.equal(authorityEpoch,"epoch-1");return candidates.slice(0,limit);},
 getDispatchAttemptForRecovery:async ({attemptId})=>({attempt_id:attemptId,state:"UNKNOWN",
  authority_epoch:"epoch-1",destination_id:"destination-1",operation:"upsert",
  outbox_id:`outbox-${attemptId}`,idempotency_key:`idem-${attemptId}`,
  payload_sha256:sha,payload:{id:attemptId},contract_id:"contract-1",
  contract_version:"1",contract_sha256:sha,fencing_generation:"1"}),
 acquireRecoveryOwnership:async ({attemptId})=>({recoveryId:`recovery-${attemptId}`,generation:1,state:"ACTIVE"}),
 assertRecoveryOwnershipCurrent:async()=>({current:true}),
 verifyDispatchOutcome:async ({outcome})=>({verified:true,terminalTransitionApplied:true,retryAllowed:outcome==="NO_EFFECT"}),
 releaseRecoveryOwnership:async()=>({state:"RELEASED"})
});
test("supervisor discovers, bounds and recovers eligible attempts in deterministic order",async()=>{
 const seen=[];const result=await runRecoverySupervisor({coordination:makeCoord([mkAttempt("a"),mkAttempt("b"),mkAttempt("c")]),
  authorityEpoch:"epoch-1",reconcilerId:"supervisor-1",authorizationRef:"approved",leaseMs:5000,maxItems:2,
  resolveAdapter:async c=>{seen.push(c.attempt_id);return fakeAdapter(c.attempt_id);}});
 assert.deepEqual(seen,["a","b"]);assert.deepEqual(result.counts,{discovered:2,committed:2,noEffect:0,unknown:0,skipped:0});
 assert.deepEqual(result.results.map(x=>x.attemptId),["a","b"]);
});
test("supervisor isolates per-item resolver failures and keeps retry blocked",async()=>{
 const result=await runRecoverySupervisor({coordination:makeCoord([mkAttempt("a"),mkAttempt("b")]),
  authorityEpoch:"epoch-1",reconcilerId:"supervisor-1",authorizationRef:"approved",leaseMs:5000,
  resolveAdapter:async c=>{if(c.attempt_id==="a")throw new Error("adapter unavailable");return fakeAdapter(c.attempt_id);}});
 assert.equal(result.results[0].state,"UNKNOWN");assert.equal(result.results[0].retryAllowed,false);
 assert.equal(result.results[1].state,"COMMITTED");assert.deepEqual(result.counts,{discovered:2,committed:1,noEffect:0,unknown:1,skipped:0});
});
test("supervisor rejects candidates from another epoch and never attempts them",async()=>{
 let resolves=0;
 const coordination=makeCoord([{...mkAttempt("foreign"),authority_epoch:"epoch-2"}]);
 const result=await runRecoverySupervisor({coordination,authorityEpoch:"epoch-1",
  reconcilerId:"supervisor-1",authorizationRef:"approved",leaseMs:5000,
  resolveAdapter:async()=>{resolves++;return fakeAdapter("foreign");}});
 assert.equal(resolves,0);assert.equal(result.results[0].state,"SKIPPED");assert.equal(result.counts.skipped,1);
});
test("supervisor enforces bounded concurrency",async()=>{
 const coordination=makeCoord(Array.from({length:6},(_,i)=>mkAttempt(String(i))));
 let active=0,peak=0;const result=await runRecoverySupervisor({coordination,authorityEpoch:"epoch-1",
  reconcilerId:"supervisor-1",authorizationRef:"approved",leaseMs:5000,concurrency:2,
  resolveAdapter:async c=>{active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,5));active--;return fakeAdapter(c.attempt_id);}});
 assert.equal(result.counts.committed,6);assert.equal(peak,2);
});
