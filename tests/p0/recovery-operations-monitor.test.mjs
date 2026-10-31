import test from "node:test";
import assert from "node:assert/strict";
import {PostgresCoordinationAdapter} from "../../src/p0/postgres-coordination-adapter.mjs";

test("recovery operations snapshot is bounded, read-only and exposes only current-epoch metadata",async()=>{
  let released=false,sql="",values=[];
  const snapshot={authority_epoch:"epoch-1",unknown_attempts:2,reconciling_attempts:1,
    active_recovery_leases:1,expired_recovery_leases:1,max_recovery_generation:"4",
    failed_or_conflicted:1,human_review_count:2,avg_completion_ms:"1250",
    recent_attempts:[{attempt_id:"attempt-1",state:"UNKNOWN",needs_human_review:true}]};
  const pool={connect:async()=>({query:async(q,v)=>{sql=q;values=v;return {rows:[snapshot]};},
    release(){released=true;}})};
  const adapter=new PostgresCoordinationAdapter(pool);
  const result=await adapter.getRecoveryOperationsSnapshot({limit:25});
  assert.deepEqual(values,[25]);
  assert.match(sql,/FROM coordination_control cc WHERE cc\.singleton=TRUE/);
  assert.match(sql,/dispatch_recovery_ownership/);
  assert.match(sql,/clock_timestamp\(\)/);
  assert.equal(result.unknown_attempts,2);
  assert.equal(result.recent_attempts[0].needs_human_review,true);
  assert.equal(released,true);
  await assert.rejects(()=>adapter.getRecoveryOperationsSnapshot({limit:101}),/RECOVERY_MONITOR_LIMIT_INVALID/);
});
