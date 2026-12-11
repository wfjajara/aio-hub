import test from "node:test";
import assert from "node:assert/strict";
import { PostgresCoordinationAdapter, CoordinationBlockedError, CoordinationConflictError } from "../../src/p0/postgres-coordination-adapter.mjs";

const epoch = "00000000-0000-4000-8000-000000000001";
function fakePool({state="ACTIVE", replayRows=[]}={}) {
  const calls=[];
  const client={
    async query(sql,params=[]) {
      calls.push({sql:sql.trim().replace(/\s+/g," ").slice(0,180),params});
      if (sql.includes("FROM coordination_control")) return {rowCount:1,rows:[{authority_epoch:epoch,operational_state:state}]};
      if (sql.includes("pg_advisory_xact_lock")) return {rowCount:1,rows:[]};
      if (sql.includes("WHERE c.idempotency_key=$1")) return {rowCount:replayRows.length,rows:replayRows};
      if (sql.includes("FROM coordination_scopes") && sql.includes("FOR UPDATE")) return {rowCount:1,rows:[{
        scope_id:"test-scope",fencing_generation:4,current_reservation_id:null,current_owner_id:null,
        lease_until:null,authority_epoch:epoch
      }]};
      if (sql.includes("AS is_live")) return {rowCount:1,rows:[{is_live:false}]};
      if (sql.includes("INSERT INTO reservations")) return {rowCount:1,rows:[{lease_until:new Date(Date.now()+60000)}]};
      return {rowCount:1,rows:[]};
    },
    release(){calls.push({sql:"RELEASE",params:[]});}
  };
  return {calls,connect:async()=>client};
}
const validInput = () => ({
  scopeId:"test-scope",ownerId:"worker-a",tenantId:"tenant-a",operation:"internal.test",
  destinationId:"aio-hub-internal-sandbox",authorizationRef:"CEO-AUTH-2026-10-31",
  idempotencyKey:"idem-001",leaseMs:30000,payload:{safe:true}
});

test("acceptAndReserve commits reservation, command and outbox in one transaction",async()=>{
  const pool=fakePool();
  const adapter=new PostgresCoordinationAdapter(pool);
  const result=await adapter.acceptAndReserve(validInput());
  const sql=pool.calls.map(x=>x.sql);
  assert.equal(sql[0],"BEGIN");
  assert.ok(sql.some(x=>x.includes("pg_advisory_xact_lock")));
  assert.ok(sql.some(x=>x.startsWith("UPDATE reservations SET status='EXPIRED'")));
  assert.ok(sql.some(x=>x.startsWith("INSERT INTO commands")));
  assert.ok(sql.some(x=>x.startsWith("INSERT INTO outbox")));
  assert.equal(sql.at(-2),"COMMIT");
  assert.equal(sql.at(-1),"RELEASE");
  assert.equal(result.fencingGeneration,5);
  assert.equal(result.replayed,false);
  assert.ok(result.payloadDigest.match(/^[a-f0-9]{64}$/));
});

test("restore-locked authority fails closed and rolls back",async()=>{
  const pool=fakePool({state:"RESTORE_LOCKED"});
  const adapter=new PostgresCoordinationAdapter(pool);
  await assert.rejects(()=>adapter.acceptAndReserve(validInput()),CoordinationBlockedError);
  const sql=pool.calls.map(x=>x.sql);
  assert.ok(sql.includes("ROLLBACK"));
  assert.ok(!sql.some(x=>x.includes("INSERT INTO outbox")));
});

test("same idempotency key and intent returns the durable prior result",async()=>{
  const existing={
    command_id:"cmd-existing",tenant_id:"tenant-a",operation:"internal.test",scope_id:"test-scope",
    owner_id:"worker-old",reservation_id:"res-existing",fencing_generation:8,authority_epoch:epoch,
    idempotency_key:"idem-001",lease_ms:30000,payload_sha256:"2f9f6c4a9d3b8f4a2e8f4d7c9b1a6e3f5c7d9a1b3e5f7c9d1a3b5e7f9c1d3a5b",
    authorization_ref:"CEO-AUTH-2026-10-31",outbox_id:"out-existing",destination_id:"aio-hub-internal-sandbox",
    lease_until:"2026-10-31T12:00:00Z"
  };
  // Use the adapter's canonical digest for the requested payload.
  const { createHash } = await import("node:crypto");
  existing.payload_sha256=createHash("sha256").update(JSON.stringify({safe:true})).digest("hex");
  const pool=fakePool({replayRows:[existing]});
  const result=await new PostgresCoordinationAdapter(pool).acceptAndReserve(validInput());
  assert.equal(result.commandId,"cmd-existing");
  assert.equal(result.outboxId,"out-existing");
  assert.equal(result.replayed,true);
  assert.ok(!pool.calls.some(x=>x.sql.includes("INSERT INTO outbox")));
});

test("same idempotency key with changed intent is rejected",async()=>{
  const { createHash } = await import("node:crypto");
  const existing={
    command_id:"cmd-existing",tenant_id:"tenant-a",operation:"internal.test",scope_id:"test-scope",
    owner_id:"worker-old",reservation_id:"res-existing",fencing_generation:8,authority_epoch:epoch,
    idempotency_key:"idem-001",payload_sha256:createHash("sha256").update(JSON.stringify({safe:false})).digest("hex"),
    authorization_ref:"CEO-AUTH-2026-10-31",outbox_id:"out-existing",destination_id:"aio-hub-internal-sandbox",
    lease_until:"2026-10-31T12:00:00Z"
  };
  const pool=fakePool({replayRows:[existing]});
  await assert.rejects(()=>new PostgresCoordinationAdapter(pool).acceptAndReserve(validInput()),
    (error)=>error instanceof CoordinationConflictError && error.code==="IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_INTENT");
  assert.ok(pool.calls.some(x=>x.sql==="ROLLBACK"));
});


test("same idempotency key with changed lease duration is rejected",async()=>{
  const { createHash } = await import("node:crypto");
  const existing={
    command_id:"cmd-existing",tenant_id:"tenant-a",operation:"internal.test",scope_id:"test-scope",
    owner_id:"worker-old",reservation_id:"res-existing",fencing_generation:8,authority_epoch:epoch,
    idempotency_key:"idem-001",lease_ms:45000,
    payload_sha256:createHash("sha256").update(JSON.stringify({safe:true})).digest("hex"),
    authorization_ref:"CEO-AUTH-2026-10-31",outbox_id:"out-existing",destination_id:"aio-hub-internal-sandbox",
    lease_until:"2026-10-31T12:00:00Z"
  };
  const pool=fakePool({replayRows:[existing]});
  await assert.rejects(()=>new PostgresCoordinationAdapter(pool).acceptAndReserve(validInput()),
    (error)=>error instanceof CoordinationConflictError && error.code==="IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_INTENT");
  assert.ok(pool.calls.some(x=>x.sql==="ROLLBACK"));
});

test("missing command authority fields are rejected before opening a transaction",async()=>{
  const pool=fakePool();
  const adapter=new PostgresCoordinationAdapter(pool);
  await assert.rejects(()=>adapter.acceptAndReserve({scopeId:"x"}),/COMMAND_MISSING/);
  assert.equal(pool.calls.length,0);
});
