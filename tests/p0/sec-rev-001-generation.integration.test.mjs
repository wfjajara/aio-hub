import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { revokeDestinationContract, admitDestinationEffect } from "../../src/p0/revocable-destination-authorization.mjs";

const databaseUrl = process.env.P0_DATABASE_URL;
const here = dirname(fileURLToPath(import.meta.url));
const digest = createHash("sha256").update("sec-rev-001-contract").digest("hex");

test("SEC-REV-001 PostgreSQL generation/revocation linearization", {
  skip: !databaseUrl ? "P0_DATABASE_URL not configured; PostgreSQL race test not run" : false,
  timeout: 60000
}, async (t) => {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: databaseUrl, max: 8 });
  try {
    const version = await pool.query("SHOW server_version_num");
    assert.ok(Number(version.rows[0].server_version_num) >= 180000);
    for (const name of [
      "001_coordination_authority.sql",
      "002_durable_destination_contract_binding.sql",
      "003_durable_dispatch_attempt_ledger.sql",
      "004_durable_recovery_ownership.sql",
      "005_sec_rev_001_authorization_generation.sql",
      "006_sec_rev_001_fail_closed_admission.sql"
    ]) {
      await pool.query(await readFile(resolve(here, "../../db/migrations", name), "utf8"));
    }

    async function fixture() {
      const id = () => randomUUID();
      const scope=id(), reservation=id(), command=id(), contract=id(), outbox=id(), attempt=id(), epoch=id(), destination=id();
      await pool.query("INSERT INTO coordination_control(singleton,authority_epoch,operational_state) VALUES(TRUE,$1,'ACTIVE') ON CONFLICT(singleton) DO UPDATE SET authority_epoch=EXCLUDED.authority_epoch,operational_state='ACTIVE'",[epoch]);
      await pool.query("INSERT INTO coordination_scopes(scope_id,fencing_generation,authority_epoch) VALUES($1,1,$2)",[scope,epoch]);
      await pool.query("INSERT INTO reservations(reservation_id,scope_id,owner_id,fencing_generation,authority_epoch,acquired_at,lease_until,status) VALUES($1,$2,'test',1,$3,clock_timestamp(),clock_timestamp()+interval '1 hour','ACTIVE')",[reservation,scope,epoch]);
      await pool.query("INSERT INTO commands(command_id,tenant_id,operation,scope_id,owner_id,reservation_id,fencing_generation,authority_epoch,idempotency_key,lease_ms,payload,payload_sha256,authorization_ref,contract_id,contract_version,contract_sha256) VALUES($1,'t','op',$2,'test',$3,1,$4,$5,1000,'{}',$6,'test',$7,'1',$6)",[command,scope,reservation,epoch,id(),digest,contract]);
      await pool.query("INSERT INTO destination_contracts(contract_id,destination_id,operation,version,owner_identity,approval_state,fencing_mode,idempotency_scope,readback_authority,consistency_window_ms,unknown_outcome_policy,contract_document_ref,contract_document,contract_sha256,approval_reference,approved_by,approved_at) VALUES($1,$3,'op','1','test','APPROVED','NATIVE_FENCING','per-command','authority',0,'BLOCK_AND_RECONCILE','test://contract','{}',$2,'test','test',clock_timestamp())",[contract,digest,destination]);
      await pool.query("INSERT INTO outbox(outbox_id,command_id,destination_id,operation,idempotency_key,payload,payload_sha256,state,contract_id,contract_version,contract_sha256) VALUES($1,$2,$3,'op',$4,'{}',$5,'CLAIMED',$6,'1',$5)",[outbox,command,destination,id(),digest,contract]);
      await pool.query("INSERT INTO dispatch_attempts(attempt_id,outbox_id,attempt_number,worker_id,destination_id,operation,idempotency_key,payload_sha256,contract_id,contract_version,contract_sha256,fencing_generation,authority_epoch,authorization_generation,state) VALUES($1,$2,1,'worker',$3,'op',$4,$5,$6,'1',$5,1,$7,1,'INTENT')",[attempt,outbox,destination,id(),digest,contract,epoch]);
      return {contract,attempt,digest};
    }

    await t.test("revocation wins before effect admission; stale intent is rejected", async () => {
      const f=await fixture();
      const revoked=await revokeDestinationContract(pool,{contractId:f.contract,expectedGeneration:1,changeReference:"test-revocation-wins"});
      assert.equal(revoked.authorizationGeneration,2);
      await assert.rejects(
        () => admitDestinationEffect(pool,{attemptId:f.attempt,contractId:f.contract,contractVersion:"1",contractSha256:f.digest,authorizationGeneration:1}),
        /DESTINATION_AUTHORIZATION_REVOKED_OR_STALE/
      );
      const effects=await pool.query("SELECT count(*)::int AS n FROM destination_effect_admissions WHERE attempt_id=$1",[f.attempt]);
      assert.equal(effects.rows[0].n,0);
    });

    await t.test("effect admission linearizes first; later revocation cannot retroactively erase it", async () => {
      const f=await fixture();
      const client=await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT contract_id FROM destination_contracts WHERE contract_id=$1 FOR UPDATE",[f.contract]);
        const admitted=await client.query("SELECT aio_admit_destination_effect($1,$2,'1',$3,1) AS ok",[f.attempt,f.contract,f.digest]);
        assert.equal(admitted.rows[0].ok,true);
        await client.query("COMMIT");
      } catch(e) { await client.query("ROLLBACK"); throw e; }
      finally { client.release(); }
      const revoked=await revokeDestinationContract(pool,{contractId:f.contract,expectedGeneration:1,changeReference:"test-effect-linearized-first"});
      assert.equal(revoked.authorizationGeneration,2);
      const effects=await pool.query("SELECT count(*)::int AS n FROM destination_effect_admissions WHERE attempt_id=$1",[f.attempt]);
      assert.equal(effects.rows[0].n,1);
    });

    await t.test("NULL generation is structurally forbidden and admission rejects invalid attempt state", async () => {
      const f=await fixture();
      const column=await pool.query("SELECT is_nullable FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='dispatch_attempts' AND column_name='authorization_generation'");
      assert.equal(column.rows[0]?.is_nullable,"NO");
      await pool.query("UPDATE dispatch_attempts SET state='UNKNOWN' WHERE attempt_id=$1",[f.attempt]);
      await assert.rejects(
        () => admitDestinationEffect(pool,{attemptId:f.attempt,contractId:f.contract,contractVersion:"1",contractSha256:f.digest,authorizationGeneration:1}),
        /DISPATCH_PERMIT_BINDING_MISMATCH/
      );
    });

    await t.test("admission rejects attempt destination or operation mismatches", async () => {
      const f=await fixture();
      await pool.query("UPDATE dispatch_attempts SET destination_id='wrong-destination' WHERE attempt_id=$1",[f.attempt]);
      await assert.rejects(
        () => admitDestinationEffect(pool,{attemptId:f.attempt,contractId:f.contract,contractVersion:"1",contractSha256:f.digest,authorizationGeneration:1}),
        /DISPATCH_PERMIT_BINDING_MISMATCH/
      );
    });

    await t.test("revocation appends immutable generation transition evidence", async () => {
      const f=await fixture();
      const revoked=await revokeDestinationContract(pool,{contractId:f.contract,expectedGeneration:1,changeReference:"test-append-only-audit"});
      assert.equal(revoked.authorizationGeneration,2);
      const events=await pool.query("SELECT previous_generation,new_generation,change_reference FROM destination_contract_revocation_events WHERE contract_id=$1",[f.contract]);
      assert.equal(events.rowCount,1);
      assert.equal(Number(events.rows[0].previous_generation),1);
      assert.equal(Number(events.rows[0].new_generation),2);
      assert.equal(events.rows[0].change_reference,"test-append-only-audit");
    });
  } finally { await pool.end(); }
});
