import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { PostgresCoordinationAdapter, CoordinationBlockedError, CoordinationConflictError } from "../../src/p0/postgres-coordination-adapter.mjs";

const databaseUrl = process.env.P0_DATABASE_URL;
const here = dirname(fileURLToPath(import.meta.url));

test("PostgreSQL 18 integration: migration, atomic reservation, idempotency and concurrency",
  { skip: !databaseUrl ? "P0_DATABASE_URL not configured; real PostgreSQL integration not run" : false },
  async (t) => {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: databaseUrl, max: 12 });
    try {
      const version = await pool.query("SHOW server_version_num");
      assert.ok(Number(version.rows[0].server_version_num) >= 180000,
        `Expected PostgreSQL 18+, got server_version_num=${version.rows[0].server_version_num}`);

      const migration = await readFile(resolve(here, "../../db/migrations/001_coordination_authority.sql"), "utf8");
      await pool.query(migration);
      const epoch = randomUUID();
      await pool.query(
        `INSERT INTO coordination_control(singleton,authority_epoch,operational_state)
         VALUES(TRUE,$1,'ACTIVE')
         ON CONFLICT(singleton) DO UPDATE SET authority_epoch=EXCLUDED.authority_epoch,
           operational_state='ACTIVE',updated_at=clock_timestamp()`,
        [epoch]
      );
      const adapter = new PostgresCoordinationAdapter(pool);
      const input = (overrides = {}) => ({
        scopeId: `scope-${randomUUID()}`, ownerId:"worker-a", tenantId:"tenant-test",
        operation:"internal.integration-test", destinationId:"aio-hub-internal-test",
        authorizationRef:"CEO-AUTH-ISOLATED-TEST", idempotencyKey:randomUUID(),
        leaseMs:30000, payload:{alpha:1,beta:2}, ...overrides
      });

      await t.test("migration creates required tables and partial unique index", async () => {
        const tables = await pool.query(
          "SELECT table_name FROM information_schema.tables WHERE table_schema=current_schema() AND table_name = ANY($1::text[])",
          [["coordination_control","coordination_scopes","reservations","commands","destination_contracts","outbox","execution_events"]]
        );
        assert.equal(tables.rowCount, 7);
        const index = await pool.query("SELECT to_regclass('reservations_one_active_per_scope') AS idx");
        assert.equal(index.rows[0].idx, "reservations_one_active_per_scope");
      });

      await t.test("concurrent distinct commands on one scope admit only one live reservation", async () => {
        const scopeId = `scope-race-${randomUUID()}`;
        const a = input({scopeId,ownerId:"worker-a"});
        const b = input({scopeId,ownerId:"worker-b"});
        const outcomes = await Promise.allSettled([adapter.acceptAndReserve(a),adapter.acceptAndReserve(b)]);
        assert.equal(outcomes.filter(x=>x.status==="fulfilled").length,1);
        assert.equal(outcomes.filter(x=>x.status==="rejected" && x.reason instanceof CoordinationConflictError &&
          x.reason.code==="RESOURCE_ALREADY_RESERVED").length,1);
        const active = await pool.query("SELECT count(*)::int AS n FROM reservations WHERE scope_id=$1 AND status='ACTIVE'",[scopeId]);
        assert.equal(active.rows[0].n,1);
      });

      await t.test("concurrent same-key same-intent retries converge on one durable command", async () => {
        const request = input({payload:{beta:2,alpha:1}});
        const [first,second] = await Promise.all([
          adapter.acceptAndReserve(request),
          adapter.acceptAndReserve({...request,payload:{alpha:1,beta:2}})
        ]);
        assert.equal(first.commandId,second.commandId);
        assert.equal(first.outboxId,second.outboxId);
        assert.equal([first.replayed,second.replayed].filter(Boolean).length,1);
        const count = await pool.query("SELECT count(*)::int AS n FROM commands WHERE idempotency_key=$1",[request.idempotencyKey]);
        assert.equal(count.rows[0].n,1);
      });

      await t.test("expired lease is replaced and stale fencing token is rejected", async () => {
        const scopeId = `scope-expire-${randomUUID()}`;
        const first = await adapter.acceptAndReserve(input({scopeId,leaseMs:50}));
        await new Promise(resolve => setTimeout(resolve,100));
        const second = await adapter.acceptAndReserve(input({scopeId,leaseMs:30000}));
        assert.ok(second.fencingGeneration > first.fencingGeneration);
        await assert.rejects(
          () => adapter.lockDispatchForAuthority({scopeId,authorityEpoch:epoch,
            fencingGeneration:first.fencingGeneration,ownerId:first.ownerId}),
          (error) => error instanceof CoordinationConflictError && error.code==="STALE_FENCING_TOKEN_REJECTED"
        );
        const statuses = await pool.query(
          "SELECT status FROM reservations WHERE scope_id=$1 ORDER BY fencing_generation",[scopeId]
        );
        assert.deepEqual(statuses.rows.map(x=>x.status),["EXPIRED","ACTIVE"]);
      });

      await t.test("restore lock blocks new commands", async () => {
        await pool.query("UPDATE coordination_control SET operational_state='RESTORE_LOCKED' WHERE singleton=TRUE");
        await assert.rejects(() => adapter.acceptAndReserve(input()),
          (error) => error instanceof CoordinationBlockedError && error.code==="AUTHORITY_RESTORE_LOCKED");
        await pool.query("UPDATE coordination_control SET operational_state='ACTIVE' WHERE singleton=TRUE");
      });

      await t.test("changed intent under an existing idempotency key is rejected", async () => {
        const request=input();
        await adapter.acceptAndReserve(request);
        await assert.rejects(() => adapter.acceptAndReserve({...request,payload:{alpha:999}}),
          (error) => error instanceof CoordinationConflictError &&
            error.code==="IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_INTENT");
      });

    } finally {
      await pool.end();
    }
  });
