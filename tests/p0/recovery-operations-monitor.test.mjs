import test from "node:test";
import assert from "node:assert/strict";
import {PostgresCoordinationAdapter} from "../../src/p0/postgres-coordination-adapter.mjs";

test("recovery operations snapshot runs in an explicit read-only transaction and exposes current-epoch metadata",async()=>{
  let released=false,sql="",values=[],calls=[];
  const snapshot={authority_epoch:"epoch-1",unknown_attempts:2,reconciling_attempts:1,
    active_recovery_leases:1,expired_recovery_leases:1,max_recovery_generation:"4",
    failed_or_conflicted:1,human_review_count:2,avg_completion_ms:"1250",
    recent_attempts:[{attempt_id:"attempt-1",state:"UNKNOWN",needs_human_review:true}]};
  const pool={connect:async()=>({query:async(q,v)=>{calls.push(q);if(q.startsWith("SELECT cc.authority_epoch")){sql=q;values=v;return {rows:[snapshot]};}return {rows:[]};},
    release(){released=true;}})};
  const adapter=new PostgresCoordinationAdapter(pool);
  const result=await adapter.getRecoveryOperationsSnapshot({limit:25});
  assert.deepEqual(calls[0],"BEGIN READ ONLY");
  assert.deepEqual(calls.at(-1),"COMMIT");
  assert.deepEqual(values,[25]);
  assert.match(sql,/FROM coordination_control cc WHERE cc\.singleton=TRUE/);
  assert.match(sql,/dispatch_recovery_ownership/);
  assert.match(sql,/clock_timestamp\(\)/);
  assert.equal(result.unknown_attempts,2);
  assert.equal(result.recent_attempts[0].needs_human_review,true);
  assert.equal(released,true);
  await assert.rejects(()=>adapter.getRecoveryOperationsSnapshot({limit:101}),/RECOVERY_MONITOR_LIMIT_INVALID/);
});

test("recovery operations snapshot rolls back on query failure",async()=>{
  const calls=[];let released=false;
  const pool={connect:async()=>({query:async(q)=>{calls.push(q);if(q.startsWith("SELECT cc.authority_epoch"))throw new Error("query failed");return {rows:[]};},release(){released=true;}})};
  const adapter=new PostgresCoordinationAdapter(pool);
  await assert.rejects(()=>adapter.getRecoveryOperationsSnapshot(),/query failed/);
  assert.deepEqual(calls,["BEGIN READ ONLY",calls[1],"ROLLBACK"]);
  assert.ok(calls[1].startsWith("SELECT cc.authority_epoch"));
  assert.equal(released,true);
});
