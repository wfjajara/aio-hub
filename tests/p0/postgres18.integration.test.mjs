import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { PostgresCoordinationAdapter, CoordinationBlockedError, CoordinationConflictError } from "../../src/p0/postgres-coordination-adapter.mjs";
import { dispatchClaimedOutboxItem } from "../../src/p0/provider-neutral-worker.mjs";
import { recoverUnknownDispatchAttempt } from "../../src/p0/provider-neutral-recovery-worker.mjs";

const databaseUrl = process.env.P0_DATABASE_URL;
const here = dirname(fileURLToPath(import.meta.url));

test("PostgreSQL 18 integration: migration, atomic reservation, idempotency and concurrency",
  { skip: !databaseUrl ? "P0_DATABASE_URL not configured; real PostgreSQL integration not run" : false, timeout: 60000 },
  async (t) => {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: databaseUrl, max: 12 });
    try {
      const version = await pool.query("SHOW server_version_num");
      assert.ok(Number(version.rows[0].server_version_num) >= 180000,
        `Expected PostgreSQL 18+, got server_version_num=${version.rows[0].server_version_num}`);

      const migration = await readFile(resolve(here, "../../db/migrations/001_coordination_authority.sql"), "utf8");
      await pool.query(migration);
      const contractMigration = await readFile(resolve(here, "../../db/migrations/002_durable_destination_contract_binding.sql"), "utf8");
      await pool.query(contractMigration);
      const dispatchAttemptMigration = await readFile(resolve(here, "../../db/migrations/003_durable_dispatch_attempt_ledger.sql"), "utf8");
      await pool.query(dispatchAttemptMigration);
      const recoveryOwnershipMigration = await readFile(resolve(here, "../../db/migrations/004_durable_recovery_ownership.sql"), "utf8");
      await pool.query(recoveryOwnershipMigration);
      const authorizationGenerationMigration = await readFile(resolve(here, "../../db/migrations/005_sec_rev_001_authorization_generation.sql"), "utf8");
      await pool.query(authorizationGenerationMigration);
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
          [["coordination_control","coordination_scopes","reservations","commands","destination_contracts","outbox","execution_events","dispatch_attempts","dispatch_recovery_ownership","destination_effect_admissions"]]
        );
        assert.equal(tables.rowCount, 10);
        const index = await pool.query("SELECT to_regclass('reservations_one_active_per_scope') AS idx");
        assert.equal(index.rows[0].idx, "reservations_one_active_per_scope");
        const recoveryIndex = await pool.query("SELECT to_regclass('dispatch_recovery_one_active_per_attempt') AS idx");
        assert.equal(recoveryIndex.rows[0].idx, "dispatch_recovery_one_active_per_attempt");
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
          () => adapter.assertAuthorityCurrent({scopeId,authorityEpoch:epoch,
            fencingGeneration:first.fencingGeneration,ownerId:first.ownerId}),
          (error) => error instanceof CoordinationConflictError && error.code==="STALE_FENCING_TOKEN_REJECTED"
        );
        const statuses = await pool.query(
          "SELECT status FROM reservations WHERE scope_id=$1 ORDER BY fencing_generation",[scopeId]
        );
        assert.deepEqual(statuses.rows.map(x=>x.status),["EXPIRED","ACTIVE"]);
      });

      await t.test("worker crash recovery reclaims expired outbox lease without duplicating command", async () => {
        // Isolated CI database: defer other dispatchable rows without inventing an outbox state.
        const request = input({scopeId:`scope-crash-${randomUUID()}`});
        const accepted = await adapter.acceptAndReserve(request);
        await pool.query(
          "UPDATE outbox SET next_attempt_at=clock_timestamp()+interval '1 hour' WHERE outbox_id<>$1 AND state IN ('PENDING','CLAIMED')",
          [accepted.outboxId]
        );
        const firstClaim = await adapter.claimNext("worker-before-crash", 50);
        assert.ok(firstClaim);
        assert.equal(firstClaim.outbox_id, accepted.outboxId);
        assert.equal(firstClaim.claim_owner, "worker-before-crash");
        await new Promise(resolve => setTimeout(resolve, 100));
        const recoveredClaim = await adapter.claimNext("worker-after-restart", 30000);
        assert.ok(recoveredClaim);
        assert.equal(recoveredClaim.outbox_id, accepted.outboxId);
        assert.equal(recoveredClaim.claim_owner, "worker-after-restart");
        assert.equal(recoveredClaim.state, "CLAIMED");
        const commands = await pool.query("SELECT count(*)::int AS n FROM commands WHERE command_id=$1",[accepted.commandId]);
        assert.equal(commands.rows[0].n,1);
      });

      await t.test("legacy authority-only API cannot authorize dispatch", async () => {
        await assert.rejects(
          () => adapter.lockDispatchForAuthority({}),
          (error) => error instanceof CoordinationBlockedError &&
            error.code === "DISPATCH_CONTRACT_GATE_REQUIRED"
        );
      });

      await t.test("transaction rollback leaves no partial command or reservation", async () => {
        const request = input({scopeId:`scope-rollback-${randomUUID()}`});
        const failingPool = {
          connect: async () => {
            const client = await pool.connect();
            return {
              query: async (sql, params) => {
                if (typeof sql === "string" && sql.includes("INSERT INTO outbox")) {
                  throw new Error("SIMULATED_OUTBOX_WRITE_FAILURE");
                }
                return client.query(sql, params);
              },
              release: () => client.release()
            };
          }
        };
        const failingAdapter = new PostgresCoordinationAdapter(failingPool);
        await assert.rejects(() => failingAdapter.acceptAndReserve(request),
          /SIMULATED_OUTBOX_WRITE_FAILURE/);
        const counts = await pool.query(
          `SELECT
             (SELECT count(*)::int FROM commands WHERE idempotency_key=$1) AS commands,
             (SELECT count(*)::int FROM reservations WHERE scope_id=$2) AS reservations,
             (SELECT count(*)::int FROM coordination_scopes WHERE scope_id=$2) AS scopes`,
          [request.idempotencyKey,request.scopeId]
        );
        assert.deepEqual(counts.rows[0],{commands:0,reservations:0,scopes:0});
      });

      await t.test("restore epoch rotation rejects pre-restore authority", async () => {
        const beforeRestore = await adapter.acceptAndReserve(input());
        const restoredEpoch = randomUUID();
        await pool.query(
          `UPDATE coordination_control SET operational_state='RESTORE_LOCKED',
             updated_at=clock_timestamp() WHERE singleton=TRUE`
        );
        await assert.rejects(() => adapter.acceptAndReserve(input()),
          error => error instanceof CoordinationBlockedError && error.code==="AUTHORITY_RESTORE_LOCKED");
        // Simulate a separately authorized recovery ceremony in this isolated test DB.
        await pool.query(
          `UPDATE coordination_control SET authority_epoch=$1,recovery_reference=$2,
             operational_state='ACTIVE',updated_at=clock_timestamp() WHERE singleton=TRUE`,
          [restoredEpoch,"isolated-independent-recovery-approval"]
        );
        await assert.rejects(
          () => adapter.assertAuthorityCurrent({
            scopeId:beforeRestore.scopeId,authorityEpoch:beforeRestore.authorityEpoch,
            fencingGeneration:beforeRestore.fencingGeneration,ownerId:beforeRestore.ownerId
          }),
          error => error instanceof CoordinationBlockedError && error.code==="DISPATCH_AUTHORITY_NOT_CURRENT"
        );
        const afterRestore = await adapter.acceptAndReserve(input());
        assert.equal(afterRestore.authorityEpoch,restoredEpoch);
        assert.notEqual(afterRestore.authorityEpoch,beforeRestore.authorityEpoch);
      });

      await t.test("restore lock blocks new commands", async () => {
        await pool.query("UPDATE coordination_control SET operational_state='RESTORE_LOCKED' WHERE singleton=TRUE");
        await assert.rejects(() => adapter.acceptAndReserve(input()),
          (error) => error instanceof CoordinationBlockedError && error.code==="AUTHORITY_RESTORE_LOCKED");
        await pool.query("UPDATE coordination_control SET operational_state='ACTIVE' WHERE singleton=TRUE");
      });

      await t.test("durable approved destination contract is bound and required at dispatch", async (contractTest) => {
        const contractEpoch = (await pool.query("SELECT authority_epoch FROM coordination_control WHERE singleton=TRUE")).rows[0].authority_epoch;
        const scopeId = `scope-contract-${randomUUID()}`;
        const contractId = randomUUID();
        const contractDocument = {
          contractId, version:"1", destinationId:"aio-hub-internal-test",
          operation:"internal.integration-test", systemOfRecord:"isolated-test-db",
          readbackAuthorityId:"isolated-test-authority", requestSchemaId:"integration-v1",
          idempotencyScope:"per-command", commitPoint:"database-commit",
          commitSemantics:"atomic", atomicityBoundary:"isolated-postgres",
          fencingEnforcement:"NATIVE_FENCING", consistencyModel:"strong",
          maxReadbackWindowMs:1000, readbackQueryId:"readback-v1",
          partialEffectPolicy:"block-and-reconcile", failureSemantics:"unknown-is-not-success",
          retryPolicy:"retry-only-after-confirmed-no-effect",
          unknownOutcomePolicy:"BLOCK_AND_RECONCILE", auditRetentionDays:365,
          correlationIdPolicy:"required", owner:"isolated-test-owner", approvalState:"APPROVED"
        };
        const canonical = (value) => {
          if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
          if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k=>`${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
          return JSON.stringify(value);
        };
        const digest = createHash("sha256").update(canonical(contractDocument)).digest("hex");
        await pool.query(
          `INSERT INTO destination_contracts(contract_id,destination_id,operation,version,owner_identity,
           approval_state,fencing_mode,idempotency_scope,readback_authority,consistency_window_ms,
           unknown_outcome_policy,contract_document_ref,contract_document,contract_sha256,
           approval_reference,approved_by,approved_at)
           VALUES($1,$2,$3,'1','isolated-test-owner','APPROVED','NATIVE_FENCING',
           'per-command','isolated-test-authority',0,'BLOCK_AND_RECONCILE',
           'isolated-test-contract://contract-v1',$4::jsonb,$5,
           'CEO-ISOLATED-TEST','test-approver',clock_timestamp())`,
          [contractId,"aio-hub-internal-test","internal.integration-test",JSON.stringify(contractDocument),digest]
        );
        const request = input({scopeId,contractId,contractVersion:"1",contractSha256:digest});
        const accepted = await adapter.acceptAndReserve(request);
        await pool.query(
          `UPDATE outbox SET state='CLAIMED',claim_owner='contract-test-worker',
           claim_until=clock_timestamp()+interval '1 minute' WHERE outbox_id=$1`,
          [accepted.outboxId]
        );
        const gateInput = {
          scopeId,authorityEpoch:contractEpoch,fencingGeneration:accepted.fencingGeneration,
          ownerId:accepted.ownerId,commandId:accepted.commandId,outboxId:accepted.outboxId,
          workerId:"contract-test-worker",contractId,contractVersion:"1",contractSha256:digest
        };
        // Adversarial scope substitution: a second scope with matching owner,
        // epoch and fencing generation must not authorize the first command.
        const unrelatedScopeId = `${scopeId}-unrelated`;
        await pool.query(
          `INSERT INTO coordination_scopes(
             scope_id,fencing_generation,current_reservation_id,current_owner_id,lease_until,authority_epoch
           ) VALUES($1,$2,$3,$4,clock_timestamp()+interval '1 minute',$5)`,
          [unrelatedScopeId,accepted.fencingGeneration,accepted.reservationId,accepted.ownerId,contractEpoch]
        );
        await assert.rejects(
          () => adapter.lockDispatchForContract({...gateInput,scopeId:unrelatedScopeId}),
          error => error instanceof CoordinationConflictError &&
            error.code === "DISPATCH_COMMAND_AUTHORITY_BINDING_MISMATCH"
        );
        const noAttemptAfterScopeSubstitution = await pool.query(
          "SELECT count(*)::int AS n FROM dispatch_attempts WHERE outbox_id=$1",
          [accepted.outboxId]
        );
        assert.equal(noAttemptAfterScopeSubstitution.rows[0].n,0);
        // Negative dispatch-gate cases: stale version and tampered digest must
        // fail before any dispatch attempt is created.
        await assert.rejects(
          () => adapter.lockDispatchForContract({...gateInput,contractVersion:"0"}),
          error => error instanceof CoordinationBlockedError &&
            error.code==="DISPATCH_DESTINATION_CONTRACT_NOT_APPROVED_OR_BOUND"
        );
        await assert.rejects(
          () => adapter.lockDispatchForContract({...gateInput,contractSha256:"0".repeat(64)}),
          error => error instanceof CoordinationBlockedError &&
            error.code==="DISPATCH_DESTINATION_CONTRACT_NOT_APPROVED_OR_BOUND"
        );
        await pool.query(
          "UPDATE destination_contracts SET approval_state='SUSPENDED' WHERE contract_id=$1",[contractId]
        );
        await assert.rejects(
          () => adapter.lockDispatchForContract(gateInput),
          error => error instanceof CoordinationBlockedError &&
            error.code==="DISPATCH_DESTINATION_CONTRACT_NOT_APPROVED_OR_BOUND"
        );
        await pool.query(
          "UPDATE destination_contracts SET approval_state='APPROVED' WHERE contract_id=$1",[contractId]
        );

        // An expired worker claim must fail closed before a dispatch intent exists.
        await pool.query(
          "UPDATE outbox SET claim_until=clock_timestamp()-interval '1 second' WHERE outbox_id=$1",
          [accepted.outboxId]
        );
        await assert.rejects(
          () => adapter.lockDispatchForContract(gateInput),
          error => error instanceof CoordinationConflictError &&
            error.code === "DISPATCH_OUTBOX_CLAIM_NOT_CURRENT"
        );
        const noAttemptAfterExpiredClaim = await pool.query(
          "SELECT count(*)::int AS n FROM dispatch_attempts WHERE outbox_id=$1",
          [accepted.outboxId]
        );
        assert.equal(noAttemptAfterExpiredClaim.rows[0].n,0);
        await pool.query(
          "UPDATE outbox SET claim_until=clock_timestamp()+interval '1 minute' WHERE outbox_id=$1",
          [accepted.outboxId]
        );

        // A current worker claim cannot compensate for an expired reservation lease.
        await pool.query(
          "UPDATE coordination_scopes SET lease_until=clock_timestamp()-interval '1 second' WHERE scope_id=$1",
          [scopeId]
        );
        await assert.rejects(
          () => adapter.lockDispatchForContract(gateInput),
          error => error instanceof CoordinationConflictError &&
            error.code === "STALE_FENCING_TOKEN_REJECTED"
        );
        const noAttemptAfterExpiredAuthorityLease = await pool.query(
          "SELECT count(*)::int AS n FROM dispatch_attempts WHERE outbox_id=$1",
          [accepted.outboxId]
        );
        assert.equal(noAttemptAfterExpiredAuthorityLease.rows[0].n,0);
        await pool.query(
          "UPDATE coordination_scopes SET lease_until=clock_timestamp()+interval '1 minute' WHERE scope_id=$1",
          [scopeId]
        );

        const gate = await adapter.lockDispatchForContract({
          scopeId,authorityEpoch:contractEpoch,fencingGeneration:accepted.fencingGeneration,
          ownerId:accepted.ownerId,commandId:accepted.commandId,outboxId:accepted.outboxId,
          workerId:"contract-test-worker",contractId,contractVersion:"1",contractSha256:digest
        });
        assert.equal(gate.authorized,true);
        assert.equal(gate.contractId,contractId);
        assert.equal(gate.fencingMode,"NATIVE_FENCING");
        assert.ok(gate.attemptId);
        assert.equal(gate.attemptNumber,1);
        const durableAttempt = await pool.query(
          "SELECT state,worker_id,contract_id,contract_version,contract_sha256 FROM dispatch_attempts WHERE attempt_id=$1",
          [gate.attemptId]
        );
        assert.equal(durableAttempt.rowCount,1);
        assert.equal(durableAttempt.rows[0].state,"INTENT");
        assert.equal(durableAttempt.rows[0].worker_id,"contract-test-worker");
        assert.equal(durableAttempt.rows[0].contract_id,contractId);
        assert.equal(durableAttempt.rows[0].contract_version,"1");
        assert.equal(durableAttempt.rows[0].contract_sha256,digest);

        // Hold an uncommitted revocation lock. The dispatch gate must wait for
        // the contract row and then observe the committed revocation.
        const revoker = await pool.connect();
        let gateOutcome;
        try {
          await revoker.query("BEGIN");
          await revoker.query("SELECT contract_id FROM destination_contracts WHERE contract_id=$1 FOR UPDATE",[contractId]);
          const racingGate = adapter.lockDispatchForContract({
            scopeId,authorityEpoch:contractEpoch,fencingGeneration:accepted.fencingGeneration,
            ownerId:accepted.ownerId,commandId:accepted.commandId,outboxId:accepted.outboxId,
            workerId:"contract-test-worker",contractId,contractVersion:"1",contractSha256:digest
          }).then(value=>({status:"authorized",value}),error=>({status:"rejected",error}));
          const early = await Promise.race([
            racingGate,
            new Promise(resolve=>setTimeout(()=>resolve({status:"still-waiting"}),50))
          ]);
          assert.equal(early.status,"still-waiting","dispatch gate must wait for the concurrent contract revocation lock");
          await revoker.query("UPDATE destination_contracts SET approval_state='REVOKED',revoked_at=clock_timestamp() WHERE contract_id=$1",[contractId]);
          await revoker.query("COMMIT");
          gateOutcome = await racingGate;
        } finally {
          try { await revoker.query("ROLLBACK"); } catch {}
          revoker.release();
        }
        assert.equal(gateOutcome.status,"rejected");
        assert.ok(gateOutcome.error instanceof CoordinationBlockedError);
        assert.equal(gateOutcome.error.code,"DISPATCH_DESTINATION_CONTRACT_NOT_APPROVED_OR_BOUND");
        await assert.rejects(
          () => adapter.lockDispatchForContract({
            scopeId,authorityEpoch:contractEpoch,fencingGeneration:accepted.fencingGeneration,
            ownerId:accepted.ownerId,commandId:accepted.commandId,outboxId:accepted.outboxId,
            workerId:"contract-test-worker",contractId,contractVersion:"1",contractSha256:digest
          }),
          (error) => error instanceof CoordinationBlockedError &&
            error.code==="DISPATCH_DESTINATION_CONTRACT_NOT_APPROVED_OR_BOUND"
        );

        // An ambiguous provider response remains unresolved and blocks retry.
        const unknown = await adapter.markDispatchAttemptUnknown({
          attemptId:gate.attemptId,workerId:"contract-test-worker",reason:"simulated-timeout-no-provider-response"
        });
        assert.equal(unknown.state,"UNKNOWN");
        assert.equal(unknown.retryAllowed,false);
        await assert.rejects(
          () => adapter.lockDispatchForContract({
            scopeId,authorityEpoch:contractEpoch,fencingGeneration:accepted.fencingGeneration,
            ownerId:accepted.ownerId,commandId:accepted.commandId,outboxId:accepted.outboxId,
            workerId:"contract-test-worker",contractId,contractVersion:"1",contractSha256:digest
          }),
          (error) => error instanceof CoordinationConflictError &&
            error.code==="DISPATCH_OUTBOX_CLAIM_NOT_CURRENT"
        );
        const reconciling = await adapter.beginDispatchReconciliation({
          attemptId:gate.attemptId,workerId:"contract-test-worker",
          reconciliationReference:"isolated-test-reconciliation-001"
        });
        assert.equal(reconciling.state,"RECONCILING");
        assert.equal(reconciling.retryAllowed,false);
        const persistedLifecycle = await pool.query(
          `SELECT a.state,o.state AS outbox_state,o.last_outcome_evidence
           FROM dispatch_attempts a JOIN outbox o USING(outbox_id) WHERE a.attempt_id=$1`,
          [gate.attemptId]
        );
        assert.equal(persistedLifecycle.rows[0].state,"RECONCILING");
        assert.equal(persistedLifecycle.rows[0].outbox_state,"BLOCKED");
        assert.equal(persistedLifecycle.rows[0].last_outcome_evidence.state,"UNKNOWN");

        // Durable recovery ownership: trusted authorizer + PostgreSQL lease arbitration.
        const recoveryAdapter = new PostgresCoordinationAdapter(pool, {
          recoveryAuthorizer: async ({reconcilerId,authorizationRef}) => ({
            authorized: authorizationRef === "isolated-approved-reconciler",
            authorityId: authorizationRef === "isolated-approved-reconciler"
              ? "isolated-recovery-authority" : ""
          })
        });
        await assert.rejects(
          () => recoveryAdapter.acquireRecoveryOwnership({
            attemptId:gate.attemptId,reconcilerId:"unauthorized-reconciler",
            authorizationRef:"not-approved",authorityEpoch:contractEpoch,leaseMs:100
          }),
          error => error instanceof CoordinationBlockedError &&
            error.code === "RECONCILER_NOT_AUTHORIZED"
        );
        const recoveryLease = await recoveryAdapter.acquireRecoveryOwnership({
          attemptId:gate.attemptId,reconcilerId:"reconciler-A",
          authorizationRef:"isolated-approved-reconciler",authorityEpoch:contractEpoch,leaseMs:75
        });
        assert.equal(recoveryLease.generation,1);
        assert.equal(recoveryLease.state,"ACTIVE");
        assert.equal((await recoveryAdapter.assertRecoveryOwnershipCurrent({
          recoveryId:recoveryLease.recoveryId,attemptId:gate.attemptId,
          reconcilerId:"reconciler-A",generation:1,authorityEpoch:contractEpoch
        })).current,true);
        await assert.rejects(
          () => recoveryAdapter.acquireRecoveryOwnership({
            attemptId:gate.attemptId,reconcilerId:"reconciler-B",
            authorizationRef:"isolated-approved-reconciler",authorityEpoch:contractEpoch,leaseMs:100
          }),
          error => error instanceof CoordinationConflictError &&
            error.code === "RECOVERY_OWNED_BY_LIVE_RECONCILER"
        );
        await new Promise(resolve => setTimeout(resolve,100));
        let takeover = await recoveryAdapter.acquireRecoveryOwnership({
          attemptId:gate.attemptId,recoveryId:randomUUID(),reconcilerId:"reconciler-B",
          authorizationRef:"isolated-approved-reconciler",authorityEpoch:contractEpoch,leaseMs:1000
        });
        assert.equal(takeover.generation,2);
        await assert.rejects(
          () => recoveryAdapter.releaseRecoveryOwnership({
            recoveryId:takeover.recoveryId,attemptId:gate.attemptId,
            reconcilerId:"reconciler-B",generation:2
          }),
          error => error instanceof CoordinationBlockedError &&
            error.code === "RECOVERY_CANNOT_RELEASE_BEFORE_TERMINAL_OUTCOME"
        );
        await assert.rejects(
          () => recoveryAdapter.assertRecoveryOwnershipCurrent({
            recoveryId:recoveryLease.recoveryId,attemptId:gate.attemptId,
            reconcilerId:"reconciler-A",generation:1,authorityEpoch:contractEpoch
          }),
          error => error instanceof CoordinationConflictError &&
            error.code === "RECOVERY_OWNERSHIP_NOT_CURRENT"
        );        await assert.rejects(
          () => adapter.verifyDispatchOutcome({
            attemptId:gate.attemptId,workerId:"contract-test-worker",
            outcome:"NO_EFFECT",evidenceReference:"untrusted-worker-claim"
          }),
          (error) => error instanceof CoordinationBlockedError &&
            error.code==="AUTHORITATIVE_EVIDENCE_VERIFIER_NOT_CONFIGURED"
        );

        // The ownership lease must still be live at finalization, not only
        // before the provider readback begins. Simulate expiry during verification.
        const expiringVerifierAdapter = new PostgresCoordinationAdapter(pool, {
          evidenceVerifier: async ({outcome,evidenceReference}) => {
            await pool.query(
              "UPDATE dispatch_recovery_ownership SET lease_until=clock_timestamp()-interval '1 second' WHERE recovery_id=$1",
              [takeover.recoveryId]
            );
            return {
              verified:true,authorityId:"isolated-test-authority",
              reference:evidenceReference,
              sha256:createHash("sha256").update(`verified:${outcome}:${evidenceReference}`).digest("hex")
            };
          }
        });
        await assert.rejects(
          () => expiringVerifierAdapter.verifyDispatchOutcome({
            attemptId:gate.attemptId,
            recoveryOwnership:{recoveryId:takeover.recoveryId,reconcilerId:"reconciler-B",generation:2,authorityEpoch:contractEpoch},
            outcome:"NO_EFFECT",evidenceReference:"expired-lease-during-readback"
          }),
          error => error instanceof CoordinationConflictError &&
            error.code === "RECOVERY_OWNERSHIP_NOT_CURRENT"
        );
        takeover = await recoveryAdapter.acquireRecoveryOwnership({
          attemptId:gate.attemptId,recoveryId:randomUUID(),reconcilerId:"reconciler-B",
          authorizationRef:"isolated-approved-reconciler",authorityEpoch:contractEpoch,leaseMs:1000
        });
        assert.equal(takeover.generation,3);

        // Positive path uses a deterministic test verifier only. This does not
        // represent a live provider integration or production authority.
        await pool.query(
          "UPDATE destination_contracts SET approval_state='APPROVED',revoked_at=NULL WHERE contract_id=$1",
          [contractId]
        );
        const verifiedAdapter = new PostgresCoordinationAdapter(pool, {
          evidenceVerifier: async ({outcome,evidenceReference}) => ({
            verified:true,authorityId:"isolated-test-authority",
            reference:evidenceReference,
            sha256:createHash("sha256").update(`verified:${outcome}:${evidenceReference}`).digest("hex"),
            providerReference:"isolated-provider-record-001"
          })
        });
        const finalized = await verifiedAdapter.verifyDispatchOutcome({
          attemptId:gate.attemptId,
          recoveryOwnership:{
            recoveryId:takeover.recoveryId,reconcilerId:"reconciler-B",
            generation:3,authorityEpoch:contractEpoch
          },
          outcome:"NO_EFFECT",evidenceReference:"isolated-test-authoritative-readback-001"
        });
        assert.equal(finalized.verified,true);
        assert.equal(finalized.terminalTransitionApplied,true);
        assert.equal(finalized.retryAllowed,true);
        assert.equal(finalized.reconciledBy,"reconciler-B");
        const finalizedRows = await pool.query(
          `SELECT a.state,a.finished_at,a.provider_reference,a.outcome_evidence,
                  o.state AS outbox_state,o.claim_owner,o.claim_until
           FROM dispatch_attempts a JOIN outbox o USING(outbox_id)
           WHERE a.attempt_id=$1`,
          [gate.attemptId]
        );
        assert.equal(finalizedRows.rows[0].state,"NO_EFFECT");
        assert.ok(finalizedRows.rows[0].finished_at);
        assert.equal(finalizedRows.rows[0].provider_reference,"isolated-provider-record-001");
        assert.equal(finalizedRows.rows[0].outbox_state,"PENDING");
        assert.equal(finalizedRows.rows[0].claim_owner,null);
        assert.equal(finalizedRows.rows[0].claim_until,null);
        assert.equal(finalizedRows.rows[0].outcome_evidence.authorityId,"isolated-test-authority");
        const released = await recoveryAdapter.releaseRecoveryOwnership({
          recoveryId:takeover.recoveryId,attemptId:gate.attemptId,
          reconcilerId:"reconciler-B",generation:3
        });
        assert.equal(released.state,"RELEASED");
        const ownershipHistory = await pool.query(
          "SELECT state,generation FROM dispatch_recovery_ownership WHERE attempt_id=$1 ORDER BY generation",
          [gate.attemptId]
        );
        assert.deepEqual(ownershipHistory.rows.map(row=>[row.state,Number(row.generation)]),
          [["EXPIRED",1],["EXPIRED",2],["RELEASED",3]]);
        await assert.rejects(
          () => verifiedAdapter.verifyDispatchOutcome({
            attemptId:gate.attemptId,workerId:"contract-test-worker",
            outcome:"NO_EFFECT",evidenceReference:"isolated-test-authoritative-readback-001"
          }),
          (error) => error instanceof CoordinationConflictError &&
            error.code==="DISPATCH_ATTEMPT_NOT_VERIFIABLE"
        );

        // Verify the other terminal outcomes with separate durable attempts.
        for (const terminalOutcome of ["COMMITTED","PARTIAL","CONFLICT"]) {
          const nextInput = input({scopeId:`scope-outcome-${terminalOutcome}-${randomUUID()}`,
            contractId,contractVersion:"1",contractSha256:digest});
          const nextAccepted = await adapter.acceptAndReserve(nextInput);
          await pool.query(
            `UPDATE outbox SET state='CLAIMED',claim_owner='outcome-test-worker',
             claim_until=clock_timestamp()+interval '1 minute' WHERE outbox_id=$1`,
            [nextAccepted.outboxId]
          );
          const nextGate = await adapter.lockDispatchForContract({
            scopeId:nextInput.scopeId,authorityEpoch:contractEpoch,
            fencingGeneration:nextAccepted.fencingGeneration,ownerId:nextAccepted.ownerId,
            commandId:nextAccepted.commandId,outboxId:nextAccepted.outboxId,
            workerId:"outcome-test-worker",contractId,contractVersion:"1",contractSha256:digest
          });
          await adapter.markDispatchAttemptUnknown({
            attemptId:nextGate.attemptId,workerId:"outcome-test-worker",
            reason:`simulated-ambiguous-${terminalOutcome.toLowerCase()}`
          });
          await adapter.beginDispatchReconciliation({
            attemptId:nextGate.attemptId,workerId:"outcome-test-worker",
            reconciliationReference:`isolated-reconcile-${terminalOutcome.toLowerCase()}`
          });
          const result = await verifiedAdapter.verifyDispatchOutcome({
            attemptId:nextGate.attemptId,workerId:"outcome-test-worker",
            outcome:terminalOutcome,
            evidenceReference:`isolated-readback-${terminalOutcome.toLowerCase()}-001`
          });
          assert.equal(result.terminalTransitionApplied,true);
          assert.equal(result.retryAllowed,false);
          const rows = await pool.query(
            `SELECT a.state,a.finished_at,o.state AS outbox_state,o.claim_owner,o.claim_until
             FROM dispatch_attempts a JOIN outbox o USING(outbox_id) WHERE a.attempt_id=$1`,
            [nextGate.attemptId]
          );
          assert.equal(rows.rows[0].state,terminalOutcome);
          assert.ok(rows.rows[0].finished_at);
          assert.equal(rows.rows[0].outbox_state,terminalOutcome);
          assert.equal(rows.rows[0].claim_owner,null);
          assert.equal(rows.rows[0].claim_until,null);
        }

        
        // Revocation during the out-of-transaction authoritative readback
        // must prevent finalization and leave the attempt blocked for review.
        const raceInput = input({scopeId:`scope-revoke-readback-${randomUUID()}`,
          contractId,contractVersion:"1",contractSha256:digest});
        const raceAccepted = await adapter.acceptAndReserve(raceInput);
        await pool.query(
          `UPDATE outbox SET state='CLAIMED',claim_owner='revoke-race-worker',
           claim_until=clock_timestamp()+interval '1 minute' WHERE outbox_id=$1`,
          [raceAccepted.outboxId]
        );
        const raceGate = await adapter.lockDispatchForContract({
          scopeId:raceInput.scopeId,authorityEpoch:contractEpoch,
          fencingGeneration:raceAccepted.fencingGeneration,ownerId:raceAccepted.ownerId,
          commandId:raceAccepted.commandId,outboxId:raceAccepted.outboxId,
          workerId:"revoke-race-worker",contractId,contractVersion:"1",contractSha256:digest
        });
        await adapter.markDispatchAttemptUnknown({
          attemptId:raceGate.attemptId,workerId:"revoke-race-worker",
          reason:"simulated-timeout-before-readback"
        });
        await adapter.beginDispatchReconciliation({
          attemptId:raceGate.attemptId,workerId:"revoke-race-worker",
          reconciliationReference:"isolated-revoke-race-reconciliation"
        });
        let verifierStarted;
        const started = new Promise(resolve => { verifierStarted=resolve; });
        let releaseVerifier;
        const waitForRelease = new Promise(resolve => { releaseVerifier=resolve; });
        const racingVerifierAdapter = new PostgresCoordinationAdapter(pool, {
          evidenceVerifier: async ({outcome,evidenceReference}) => {
            verifierStarted();
            await waitForRelease;
            return {verified:true,authorityId:"isolated-test-authority",
              reference:evidenceReference,
              sha256:createHash("sha256").update(`verified:${outcome}:${evidenceReference}`).digest("hex")};
          }
        });
        const finalization = racingVerifierAdapter.verifyDispatchOutcome({
          attemptId:raceGate.attemptId,workerId:"revoke-race-worker",
          outcome:"COMMITTED",evidenceReference:"isolated-revoke-race-readback"
        });
        await started;
        await pool.query(
          "UPDATE destination_contracts SET approval_state='REVOKED',revoked_at=clock_timestamp() WHERE contract_id=$1",
          [contractId]
        );
        releaseVerifier();
        await assert.rejects(
          () => finalization,
          error => error instanceof CoordinationBlockedError &&
            error.code==="DISPATCH_OUTCOME_CONTRACT_NOT_CURRENT"
        );
        const raceState = await pool.query(
          `SELECT a.state,o.state AS outbox_state FROM dispatch_attempts a
           JOIN outbox o USING(outbox_id) WHERE a.attempt_id=$1`,
          [raceGate.attemptId]
        );
        assert.equal(raceState.rows[0].state,"RECONCILING");
        assert.equal(raceState.rows[0].outbox_state,"BLOCKED");

        // Exercise the provider-neutral worker against the real PostgreSQL
        // coordination adapter: competing claims, durable UNKNOWN, recovery
        // lease takeover, stale reconciler rejection, and takeover finalization.
        await pool.query(
          "UPDATE destination_contracts SET approval_state='APPROVED',revoked_at=NULL WHERE contract_id=$1",
          [contractId]
        );
        const workerCoordination = new PostgresCoordinationAdapter(pool, {
          recoveryAuthorizer: async ({reconcilerId,authorizationRef}) => ({
            authorized: authorizationRef === "isolated-worker-reconciler",
            authorityId: authorizationRef === "isolated-worker-reconciler"
              ? `isolated-authority:${reconcilerId}` : ""
          }),
          evidenceVerifier: async ({outcome,evidenceReference,actor}) => ({
            verified: true, authorityId: `isolated-authority:${actor.id}`,
            reference: evidenceReference,
            sha256: createHash("sha256").update(`verified:${outcome}:${evidenceReference}`).digest("hex")
          })
        });
        const fakeProvider = (overrides={}) => ({
          providerId:"isolated-fake-provider",destinationId:"aio-hub-internal-test",
          operation:"internal.integration-test",enforcementMode:"DESTINATION_FENCING",
          supportsIdempotency:true,
          execute:async()=>({reference:"isolated-fake-execution"}),
          readback:async()=>({outcome:"COMMITTED",reference:"isolated-fake-readback"}),
          verifyEvidence:async evidence=>({
            verified:true,outcome:evidence.outcome,authorityId:"isolated-fake-authority",
            reference:evidence.reference,
            sha256:createHash("sha256").update(`fake:${evidence.outcome}:${evidence.reference}`).digest("hex")
          }),
          ...overrides
        });
        const makeWorkerItem = async (suffix) => {
          const request=input({scopeId:`scope-worker-${suffix}-${randomUUID()}`,
            contractId,contractVersion:"1",contractSha256:digest});
          const accepted=await adapter.acceptAndReserve(request);
          await pool.query(
            "UPDATE outbox SET next_attempt_at=clock_timestamp()+interval '1 hour' WHERE outbox_id<>$1 AND state IN ('PENDING','CLAIMED')",
            [accepted.outboxId]
          );
          return {request,accepted};
        };

        await contractTest.test("integrated worker: competing PostgreSQL claims admit one worker and commit after readback", async()=>{
          const {accepted}=await makeWorkerItem("concurrent");
          const [claimA,claimB]=await Promise.all([
            adapter.claimNext("integrated-worker-A",60000),
            adapter.claimNext("integrated-worker-B",60000)
          ]);
          const claims=[claimA,claimB].filter(Boolean);
          assert.equal(claims.length,1,"one PostgreSQL row lock may grant only one live claim");
          const claimed=claims[0], workerId=claimed.claim_owner;
          assert.equal(claimed.outbox_id,accepted.outboxId);
          const authority={scopeId:accepted.scopeId,ownerId:accepted.ownerId,
            authorityEpoch:accepted.authorityEpoch,fencingGeneration:accepted.fencingGeneration};
          let executeCalls=0,readbackCalls=0;
          const result=await Promise.race([dispatchClaimedOutboxItem({
            coordination:workerCoordination,claimed,authority,workerId,
            adapter:fakeProvider({
              execute:async()=>{executeCalls++;return {reference:"integrated-execution-001"};},
              readback:async()=>{readbackCalls++;return {outcome:"COMMITTED",reference:"integrated-readback-001"};}
            }),
            recovery:{reconcilerId:workerId,authorizationRef:"isolated-worker-reconciler",leaseMs:30000}
          }), new Promise((_,reject)=>setTimeout(()=>reject(new Error("INTEGRATED_WORKER_TIMEOUT")),5000))]);
          assert.equal(result.state,"COMMITTED");
          assert.equal(result.retryAllowed,false);
          assert.equal(result.recoveryLeaseReleased,true);
          assert.equal(executeCalls,1);
          assert.equal(readbackCalls,1);
          const persisted=await pool.query(
            `SELECT a.state,o.state AS outbox_state,ro.state AS recovery_state
             FROM dispatch_attempts a JOIN outbox o USING(outbox_id)
             JOIN dispatch_recovery_ownership ro USING(attempt_id)
             WHERE a.attempt_id=$1`,[result.attemptId]
          );
          assert.deepEqual(persisted.rows[0],{
            state:"COMMITTED",outbox_state:"COMMITTED",recovery_state:"RELEASED"
          });
        });

        await contractTest.test("integrated worker: expired recovery lease takeover fences stale worker and allows new owner to reconcile", async()=>{
          const {accepted}=await makeWorkerItem("takeover");
          const claimed=await adapter.claimNext("integrated-worker-stale",60000);
          assert.ok(claimed);
          assert.equal(claimed.outbox_id,accepted.outboxId);
          const authority={scopeId:accepted.scopeId,ownerId:accepted.ownerId,
            authorityEpoch:accepted.authorityEpoch,fencingGeneration:accepted.fencingGeneration};
          let readbackStartedResolve,releaseReadbackResolve;
          const readbackStarted=new Promise(resolve=>{readbackStartedResolve=resolve;});
          const releaseReadback=new Promise(resolve=>{releaseReadbackResolve=resolve;});
          const staleWorkerPromise=dispatchClaimedOutboxItem({
            coordination:workerCoordination,claimed,authority,workerId:"integrated-worker-stale",
            adapter:fakeProvider({
              readback:async()=>{
                readbackStartedResolve();
                await releaseReadback;
                return {outcome:"COMMITTED",reference:"takeover-readback-001"};
              }
            }),
            recovery:{reconcilerId:"integrated-worker-stale",
              authorizationRef:"isolated-worker-reconciler",leaseMs:30000}
          });
          await readbackStarted;
          const expired=await pool.query(
            `UPDATE dispatch_recovery_ownership SET lease_until=clock_timestamp()-interval '1 second'
             WHERE attempt_id=(SELECT attempt_id FROM dispatch_attempts WHERE outbox_id=$1)
             RETURNING attempt_id,recovery_id,generation`,[accepted.outboxId]
          );
          assert.equal(expired.rowCount,1);
          const attemptId=expired.rows[0].attempt_id;
          const takeover=await workerCoordination.acquireRecoveryOwnership({
            attemptId,reconcilerId:"integrated-reconciler-takeover",
            authorizationRef:"isolated-worker-reconciler",authorityEpoch:accepted.authorityEpoch,leaseMs:30000
          });
          assert.equal(takeover.generation,2);
          releaseReadbackResolve();
          const staleResult=await staleWorkerPromise;
          assert.equal(staleResult.state,"UNKNOWN");
          assert.equal(staleResult.retryAllowed,false);
          const takeoverFinalized=await workerCoordination.verifyDispatchOutcome({
            attemptId,recoveryOwnership:{
              recoveryId:takeover.recoveryId,reconcilerId:"integrated-reconciler-takeover",
              generation:takeover.generation,authorityEpoch:accepted.authorityEpoch
            },
            outcome:"COMMITTED",evidenceReference:"takeover-readback-001"
          });
          assert.equal(takeoverFinalized.terminalTransitionApplied,true);
          assert.equal(takeoverFinalized.retryAllowed,false);
          const released=await workerCoordination.releaseRecoveryOwnership({
            recoveryId:takeover.recoveryId,attemptId,
            reconcilerId:"integrated-reconciler-takeover",generation:takeover.generation
          });
          assert.equal(released.state,"RELEASED");
          const persisted=await pool.query(
            `SELECT a.state,o.state AS outbox_state,ro.state AS recovery_state,
                    ro.reconciler_id,ro.generation
             FROM dispatch_attempts a JOIN outbox o USING(outbox_id)
             JOIN dispatch_recovery_ownership ro USING(attempt_id)
             WHERE a.attempt_id=$1 ORDER BY ro.generation DESC LIMIT 1`,[attemptId]
          );
          assert.deepEqual(persisted.rows[0],{
            state:"COMMITTED",outbox_state:"COMMITTED",recovery_state:"RELEASED",
            reconciler_id:"integrated-reconciler-takeover",generation:"2"
          });
        });

        await contractTest.test("independent recovery worker resumes persisted UNKNOWN after original worker is gone",async()=>{
          const {accepted}=await makeWorkerItem("process-restart-recovery");
          const claimed=await adapter.claimNext("original-dispatch-worker",60000);
          assert.ok(claimed);
          assert.equal(claimed.outbox_id,accepted.outboxId);
          const gate=await workerCoordination.lockDispatchForContract({
            scopeId:accepted.scopeId,authorityEpoch:accepted.authorityEpoch,
            fencingGeneration:accepted.fencingGeneration,ownerId:accepted.ownerId,
            commandId:accepted.commandId,outboxId:accepted.outboxId,
            workerId:"original-dispatch-worker",contractId,contractVersion:"1",contractSha256:digest
          });
          await workerCoordination.markDispatchAttemptUnknown({
            attemptId:gate.attemptId,workerId:"original-dispatch-worker",
            reason:"original-process-terminated-after-ambiguous-dispatch"
          });
          const persisted=await workerCoordination.getDispatchAttemptForRecovery({
            attemptId:gate.attemptId,authorityEpoch:accepted.authorityEpoch
          });
          assert.equal(persisted.state,"UNKNOWN");
          let executeCalls=0,readbackCalls=0;
          const restartedCoordination=new PostgresCoordinationAdapter(pool,{
            recoveryAuthorizer:async ({reconcilerId,authorizationRef})=>({
              authorized:authorizationRef==="isolated-worker-reconciler",
              authorityId:`restart-authority:${reconcilerId}`
            }),
            evidenceVerifier:async ({outcome,evidenceReference,actor})=>({
              verified:true,authorityId:`restart-authority:${actor.id}`,
              reference:evidenceReference,
              sha256:createHash("sha256").update(`verified:${outcome}:${evidenceReference}`).digest("hex")
            })
          });
          const result=await recoverUnknownDispatchAttempt({
            coordination:restartedCoordination,attemptId:gate.attemptId,
            authorityEpoch:accepted.authorityEpoch,reconcilerId:"fresh-process-reconciler",
            authorizationRef:"isolated-worker-reconciler",leaseMs:30000,
            adapter:fakeProvider({
              execute:async()=>{executeCalls++;throw new Error("recovery must never execute");},
              readback:async input=>{
                readbackCalls++;
                assert.equal(input.executionReference,null);
                assert.equal(input.idempotencyKey,claimed.idempotency_key);
                assert.equal(input.attemptId,gate.attemptId);
                return {outcome:"COMMITTED",reference:"restart-readback-001"};
              }
            })
          });
          assert.equal(result.state,"COMMITTED");
          assert.equal(result.retryAllowed,false);
          assert.equal(result.recoveryLeaseReleased,true);
          assert.equal(result.recoveryGeneration,1);
          assert.equal(executeCalls,0);
          assert.equal(readbackCalls,1);
          const finalState=await pool.query(
            `SELECT a.state,o.state AS outbox_state,ro.state AS recovery_state,
                    ro.reconciler_id,ro.generation
             FROM dispatch_attempts a JOIN outbox o USING(outbox_id)
             JOIN dispatch_recovery_ownership ro USING(attempt_id)
             WHERE a.attempt_id=$1`,[gate.attemptId]
          );
          assert.deepEqual(finalState.rows[0],{
            state:"COMMITTED",outbox_state:"COMMITTED",recovery_state:"RELEASED",
            reconciler_id:"fresh-process-reconciler",generation:"1"
          });
        });
        
        await contractTest.test("PostgreSQL recovery discovery returns only current-epoch UNKNOWN attempts",async()=>{
          const {accepted}=await makeWorkerItem("supervisor-discovery");
          const claimed=await adapter.claimNext("discovery-original-worker",60000);
          assert.ok(claimed);
          assert.equal(claimed.outbox_id,accepted.outboxId);
          const gate=await workerCoordination.lockDispatchForContract({
            scopeId:accepted.scopeId,authorityEpoch:accepted.authorityEpoch,
            fencingGeneration:accepted.fencingGeneration,ownerId:accepted.ownerId,
            commandId:accepted.commandId,outboxId:accepted.outboxId,
            workerId:"discovery-original-worker",contractId,contractVersion:"1",contractSha256:digest
          });
          await workerCoordination.markDispatchAttemptUnknown({
            attemptId:gate.attemptId,workerId:"discovery-original-worker",
            reason:"supervisor-discovery-test"
          });
          const discovered=await adapter.listRecoverableDispatchAttempts({
            authorityEpoch:accepted.authorityEpoch,limit:100
          });
          assert.ok(discovered.some(row=>row.attempt_id===gate.attemptId && row.state==="UNKNOWN"));
          assert.ok(discovered.every(row=>row.authority_epoch===accepted.authorityEpoch));
          const snapshot=await adapter.getRecoveryOperationsSnapshot({limit:10});
          assert.equal(snapshot.authority_epoch,accepted.authorityEpoch);
          assert.ok(Number(snapshot.unknown_attempts)>=1);
          assert.ok(snapshot.recent_attempts.some(row=>row.attempt_id===gate.attemptId));
          assert.ok(Number(snapshot.human_review_count)>=1);
        });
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
