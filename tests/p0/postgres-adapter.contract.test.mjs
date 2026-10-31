import test from "node:test";
import assert from "node:assert/strict";
import { PostgresCoordinationAdapter, CoordinationBlockedError } from "../../src/p0/postgres-coordination-adapter.mjs";

function fakePool({state="ACTIVE",epoch="00000000-0000-4000-8000-000000000001"}={}) {
  const calls=[];
  const client={
    async query(sql,params=[]) {
      calls.push({sql:sql.trim().split(/\s+/).slice(0,4).join(" "),params});
      if (sql.includes("FROM coordination_control")) return {rowCount:1,rows:[{authority_epoch:epoch,operational_state:state}]};
      if (sql.includes("FROM coordination_scopes") && sql.includes("FOR UPDATE")) return {rowCount:1,rows:[{
        scope_id:"test-scope",fencing_generation:4,current_reservation_id:null,current_owner_id:null,
        lease_until:null,authority_epoch:epoch
      }]};
      if (sql.includes("INSERT INTO reservations")) return {rowCount:1,rows:[{lease_until:new Date(Date.now()+60000)}]};
      return {rowCount:1,rows:[]};
    },
    release(){calls.push({sql:"RELEASE",params:[]});}
  };
  return {calls,connect:async()=>client};
}

test("acceptAndReserve commits reservation, command and outbox in one transaction",async()=>{
  const pool=fakePool();
  const adapter=new PostgresCoordinationAdapter(pool);
  const result=await adapter.acceptAndReserve({
    scopeId:"test-scope",ownerId:"worker-a",tenantId:"tenant-a",operation:"internal.test",
    destinationId:"aio-hub-internal-sandbox",authorizationRef:"CEO-AUTH-2026-10-31",
    leaseMs:30000,payload:{safe:true}
  });
  const sql=pool.calls.map(x=>x.sql);
  assert.equal(sql[0],"BEGIN");
  assert.ok(sql.some(x=>x.startsWith("INSERT INTO commands")));
  assert.ok(sql.some(x=>x.startsWith("INSERT INTO outbox")));
  assert.equal(sql.at(-2),"COMMIT");
  assert.equal(sql.at(-1),"RELEASE");
  assert.equal(result.fencingGeneration,5);
  assert.ok(result.payloadDigest.match(/^[a-f0-9]{64}$/));
});

test("restore-locked authority fails closed and rolls back",async()=>{
  const pool=fakePool({state:"RESTORE_LOCKED"});
  const adapter=new PostgresCoordinationAdapter(pool);
  await assert.rejects(()=>adapter.acceptAndReserve({
    scopeId:"test-scope",ownerId:"worker-a",tenantId:"tenant-a",operation:"internal.test",
    destinationId:"aio-hub-internal-sandbox",authorizationRef:"CEO-AUTH-2026-10-31",
    leaseMs:30000,payload:{safe:true}
  }),CoordinationBlockedError);
  const sql=pool.calls.map(x=>x.sql);
  assert.ok(sql.includes("ROLLBACK"));
  assert.ok(!sql.some(x=>x.startsWith("INSERT INTO outbox")));
});

test("missing command authority fields are rejected before opening a transaction",async()=>{
  const pool=fakePool();
  const adapter=new PostgresCoordinationAdapter(pool);
  await assert.rejects(()=>adapter.acceptAndReserve({scopeId:"x"}),/COMMAND_MISSING/);
  assert.equal(pool.calls.length,0);
});
