import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";
import { validateDestinationContract, assertContractAllowsAutonomousExecution } from "./destination-contract.mjs";

export class CoordinationConflictError extends Error {
  constructor(code) { super(code); this.name = "CoordinationConflictError"; this.code = code; }
}
export class CoordinationBlockedError extends Error {
  constructor(code) { super(code); this.name = "CoordinationBlockedError"; this.code = code; }
}

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const canonicalJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
};
const required = (obj, keys) => keys.filter((k) => obj?.[k] === undefined || obj[k] === null || obj[k] === "");

export class PostgresCoordinationAdapter {
  constructor(pool, options = {}) {
    if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL-compatible pool is required");
    if (options.evidenceVerifier !== undefined && typeof options.evidenceVerifier !== "function") {
      throw new TypeError("DISPATCH_EVIDENCE_VERIFIER_MUST_BE_FUNCTION");
    }
    if (options.recoveryAuthorizer !== undefined && typeof options.recoveryAuthorizer !== "function") {
      throw new TypeError("RECOVERY_AUTHORIZER_MUST_BE_FUNCTION");
    }
    this.pool = pool;
    this.evidenceVerifier = options.evidenceVerifier ?? null;
    this.recoveryAuthorizer = options.recoveryAuthorizer ?? null;
  }

  /**
   * Atomically accepts a command, obtains the current reservation generation,
   * persists the command and writes its outbox intent in one DB transaction.
   * No external effect is performed by this method.
   */
  async acceptAndReserve(input) {
    const missing = required(input, ["scopeId","ownerId","tenantId","operation","destinationId","authorizationRef","idempotencyKey"]);
    if (missing.length) throw new TypeError(`COMMAND_MISSING:${missing.join(",")}`);
    if (!Number.isSafeInteger(input.leaseMs) || input.leaseMs <= 0) throw new TypeError("LEASE_MS_INVALID");
    const contractFields = [input.contractId, input.contractVersion, input.contractSha256];
    const hasContractBinding = contractFields.some((value) => value !== undefined && value !== null && value !== "");
    if (hasContractBinding && (contractFields.some((value) => value === undefined || value === null || value === "") ||
        !/^[a-f0-9]{64}$/.test(input.contractSha256))) {
      throw new TypeError("DESTINATION_CONTRACT_BINDING_INVALID");
    }
    const payloadText = canonicalJson(input.payload ?? {});
    const payloadDigest = sha256(payloadText);
    const commandId = input.commandId ?? randomUUID();
    const reservationId = randomUUID();
    const outboxId = randomUUID();
    const idempotencyKey = input.idempotencyKey;
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const control = await client.query(
        "SELECT authority_epoch, operational_state FROM coordination_control WHERE singleton = TRUE FOR SHARE"
      );
      if (control.rowCount !== 1) throw new CoordinationBlockedError("COORDINATION_CONTROL_NOT_INITIALIZED");
      if (control.rows[0].operational_state !== "ACTIVE") throw new CoordinationBlockedError("AUTHORITY_RESTORE_LOCKED");
      if (hasContractBinding) {
        const contract = await client.query(
          `SELECT destination_id,operation,version,approval_state,contract_document,contract_sha256,fencing_mode
           FROM destination_contracts WHERE contract_id=$1 FOR SHARE`,
          [input.contractId]
        );
        const row = contract.rows[0];
        if (!row || row.destination_id !== input.destinationId || row.operation !== input.operation ||
            row.version !== input.contractVersion || row.approval_state !== "APPROVED" ||
            !row.contract_document || row.contract_sha256 !== input.contractSha256 ||
            sha256(canonicalJson(row.contract_document)) !== input.contractSha256 ||
            row.fencing_mode === "MANUAL_ONLY") {
          throw new CoordinationBlockedError("DESTINATION_CONTRACT_NOT_APPROVED_OR_BOUND");
        }
        try {
          const validated = validateDestinationContract(row.contract_document);
          assertContractAllowsAutonomousExecution(validated);
          if (validated.contractId !== input.contractId || validated.version !== input.contractVersion ||
              validated.destinationId !== input.destinationId || validated.operation !== input.operation) {
            throw new TypeError("DESTINATION_CONTRACT_IDENTITY_MISMATCH");
          }
        } catch {
          throw new CoordinationBlockedError("DESTINATION_CONTRACT_SCHEMA_INVALID");
        }
      }

      // Serialize retries using the database transaction lock, including retries
      // that arrive concurrently on different application workers.
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [idempotencyKey]);
      const replay = await client.query(
        `SELECT c.command_id,c.tenant_id,c.operation,c.scope_id,c.owner_id,c.reservation_id,
                c.fencing_generation,c.authority_epoch,c.idempotency_key,c.lease_ms,c.payload_sha256,
                c.authorization_ref,c.contract_id,c.contract_version,c.contract_sha256,
                o.outbox_id,o.destination_id,r.lease_until
         FROM commands c
         JOIN outbox o ON o.command_id=c.command_id
         JOIN reservations r ON r.reservation_id=c.reservation_id
         WHERE c.idempotency_key=$1`,
        [idempotencyKey]
      );
      if (replay.rowCount === 1) {
        const existing = replay.rows[0];
        const sameIntent =
          existing.tenant_id === input.tenantId &&
          existing.operation === input.operation &&
          existing.scope_id === input.scopeId &&
          existing.destination_id === input.destinationId &&
          existing.payload_sha256 === payloadDigest &&
          Number(existing.lease_ms) === input.leaseMs &&
          existing.authorization_ref === input.authorizationRef &&
          (existing.contract_id ?? null) === (input.contractId ?? null) &&
          (existing.contract_version ?? null) === (input.contractVersion ?? null) &&
          (existing.contract_sha256 ?? null) === (input.contractSha256 ?? null);
        if (!sameIntent) throw new CoordinationConflictError("IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_INTENT");
        await client.query("COMMIT");
        return Object.freeze({
          commandId: existing.command_id,
          reservationId: existing.reservation_id,
          outboxId: existing.outbox_id,
          idempotencyKey: existing.idempotency_key,
          scopeId: existing.scope_id,
          ownerId: existing.owner_id,
          fencingGeneration: Number(existing.fencing_generation),
          authorityEpoch: existing.authority_epoch,
          payloadDigest: existing.payload_sha256,
          leaseUntil: existing.lease_until,
          replayed: true
        });
      }

      await client.query(
        "INSERT INTO coordination_scopes(scope_id, authority_epoch) VALUES ($1,$2) ON CONFLICT (scope_id) DO NOTHING",
        [input.scopeId, control.rows[0].authority_epoch]
      );
      const scopeResult = await client.query(
        "SELECT * FROM coordination_scopes WHERE scope_id = $1 FOR UPDATE",
        [input.scopeId]
      );
      if (scopeResult.rowCount !== 1) throw new CoordinationBlockedError("SCOPE_NOT_FOUND");
      const scope = scopeResult.rows[0];
      if (scope.authority_epoch !== control.rows[0].authority_epoch) {
        throw new CoordinationBlockedError("SCOPE_EPOCH_MISMATCH");
      }

      // Expire the prior row before inserting the replacement; otherwise the
      // partial unique index can reject a logically expired ACTIVE reservation.
      await client.query(
        `UPDATE reservations SET status='EXPIRED'
         WHERE scope_id=$1 AND status='ACTIVE' AND lease_until <= clock_timestamp()`,
        [input.scopeId]
      );
      const liveLease = await client.query(
        "SELECT (lease_until > clock_timestamp()) AS is_live FROM coordination_scopes WHERE scope_id=$1",
        [input.scopeId]
      );
      if (scope.current_reservation_id && liveLease.rows[0]?.is_live) {
        throw new CoordinationConflictError("RESOURCE_ALREADY_RESERVED");
      }

      const generation = Number(scope.fencing_generation) + 1;
      if (!Number.isSafeInteger(generation) || generation <= Number(scope.fencing_generation)) {
        throw new CoordinationBlockedError("FENCING_GENERATION_INVALID");
      }
      const reservation = await client.query(
        `INSERT INTO reservations(reservation_id,scope_id,owner_id,fencing_generation,authority_epoch,acquired_at,lease_until,status)
         VALUES ($1,$2,$3,$4,$5,clock_timestamp(),clock_timestamp()+($6::bigint * interval '1 millisecond'),'ACTIVE')
         RETURNING lease_until`,
        [reservationId,input.scopeId,input.ownerId,generation,control.rows[0].authority_epoch,input.leaseMs]
      );
      await client.query(
        `UPDATE reservations SET status='SUPERSEDED'
         WHERE scope_id=$1 AND reservation_id<>$2 AND status='ACTIVE'`,
        [input.scopeId,reservationId]
      );
      await client.query(
        `UPDATE coordination_scopes SET fencing_generation=$2,current_reservation_id=$3,
         current_owner_id=$4,lease_until=$5,updated_at=clock_timestamp() WHERE scope_id=$1`,
        [input.scopeId,generation,reservationId,input.ownerId,reservation.rows[0].lease_until]
      );
      await client.query(
        `INSERT INTO commands(command_id,tenant_id,operation,scope_id,owner_id,reservation_id,
         fencing_generation,authority_epoch,idempotency_key,lease_ms,payload,payload_sha256,authorization_ref,
         contract_id,contract_version,contract_sha256)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,$15,$16)`,
        [commandId,input.tenantId,input.operation,input.scopeId,input.ownerId,reservationId,
          generation,control.rows[0].authority_epoch,idempotencyKey,input.leaseMs,payloadText,payloadDigest,
          input.authorizationRef,input.contractId ?? null,input.contractVersion ?? null,input.contractSha256 ?? null]
      );
      await client.query(
        `INSERT INTO outbox(outbox_id,command_id,destination_id,operation,idempotency_key,payload,payload_sha256,state,
         contract_id,contract_version,contract_sha256)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,'PENDING',$8,$9,$10)`,
        [outboxId,commandId,input.destinationId,input.operation,idempotencyKey,payloadText,payloadDigest,
          input.contractId ?? null,input.contractVersion ?? null,input.contractSha256 ?? null]
      );
      await client.query(
        `INSERT INTO execution_events(event_id,correlation_id,event_type,aggregate_type,aggregate_id,
         authority_epoch,fencing_generation,evidence)
         VALUES ($1,$2,'COMMAND_ACCEPTED','command',$3,$4,$5,$6::jsonb)`,
        [randomUUID(),commandId,commandId,control.rows[0].authority_epoch,generation,
          JSON.stringify({reservationId,outboxId,authorizationRef:input.authorizationRef,payloadDigest})]
      );
      await client.query("COMMIT");
      return Object.freeze({commandId,reservationId,outboxId,idempotencyKey,scopeId:input.scopeId,
        ownerId:input.ownerId,fencingGeneration:generation,authorityEpoch:control.rows[0].authority_epoch,
        payloadDigest,leaseUntil:reservation.rows[0].lease_until,replayed:false});
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch {}
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Claims a pending outbox item durably. This is not permission to dispatch:
   * a destination adapter must independently validate epoch, generation,
   * current authority and its operation-specific DestinationContract.
   */
  async claimNext(workerId, leaseMs) {
    if (!workerId || !Number.isSafeInteger(leaseMs) || leaseMs <= 0) throw new TypeError("WORKER_LEASE_INVALID");
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        `WITH candidate AS (
           SELECT outbox_id FROM outbox
           WHERE (state='PENDING' OR (state='CLAIMED' AND claim_until < clock_timestamp()))
             AND next_attempt_at <= clock_timestamp()
           ORDER BY created_at
           FOR UPDATE SKIP LOCKED LIMIT 1
         )
         UPDATE outbox o SET state='CLAIMED',claim_owner=$1,
           claim_until=clock_timestamp()+($2::bigint * interval '1 millisecond'),
           updated_at=clock_timestamp()
         FROM candidate c WHERE o.outbox_id=c.outbox_id
         RETURNING o.*`,
        [workerId,leaseMs]
      );
      await client.query("COMMIT");
      return result.rows[0] ?? null;
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch {}
      throw error;
    } finally { client.release(); }
  }


  /**
   * Mandatory durable gate immediately before a protected destination effect.
   * Unlike lockDispatchForAuthority (legacy local-authority check), this method
   * also binds the claimed outbox item to an exact APPROVED contract version.
   * It performs no external effect; the destination adapter must still enforce
   * native fencing or the contract's idempotency + authoritative-readback mode.
   */
  async lockDispatchForContract({ scopeId, authorityEpoch, fencingGeneration, ownerId,
    commandId, outboxId, workerId, contractId, contractVersion, contractSha256 }) {
    const missing = required({scopeId,authorityEpoch,fencingGeneration,ownerId,
      commandId,outboxId,workerId,contractId,contractVersion,contractSha256},
      ["scopeId","authorityEpoch","fencingGeneration","ownerId","commandId","outboxId",
       "workerId","contractId","contractVersion","contractSha256"]);
    if (missing.length) throw new TypeError(`DISPATCH_CONTRACT_BINDING_MISSING:${missing.join(",")}`);
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const control = await client.query(
        "SELECT authority_epoch,operational_state FROM coordination_control WHERE singleton=TRUE FOR SHARE"
      );
      if (control.rowCount !== 1 || control.rows[0].operational_state !== "ACTIVE" ||
          control.rows[0].authority_epoch !== authorityEpoch) {
        throw new CoordinationBlockedError("DISPATCH_AUTHORITY_NOT_CURRENT");
      }
      const binding = await client.query(
        `SELECT o.state,o.claim_owner,o.claim_until,
                (o.claim_until > clock_timestamp()) AS claim_live,
                o.destination_id,o.operation,
                o.contract_id AS outbox_contract_id,o.contract_version AS outbox_contract_version,
                o.contract_sha256 AS outbox_contract_sha256,
                c.command_id,c.scope_id AS command_scope_id,c.owner_id AS command_owner_id,
                c.reservation_id AS command_reservation_id,
                c.fencing_generation AS command_fencing_generation,c.authority_epoch AS command_authority_epoch,
                c.contract_id AS command_contract_id,
                c.contract_version AS command_contract_version,c.contract_sha256 AS command_contract_sha256,
                dc.destination_id AS contract_destination_id,dc.operation AS contract_operation,
                dc.version AS persisted_contract_version,dc.approval_state,dc.contract_document,
                dc.contract_sha256 AS persisted_contract_sha256,dc.fencing_mode,dc.authorization_generation
         FROM outbox o
         JOIN commands c ON c.command_id=o.command_id
         JOIN destination_contracts dc ON dc.contract_id=$3
         WHERE o.outbox_id=$1 AND c.command_id=$2
         FOR UPDATE OF o,c
         FOR SHARE OF dc`,
        [outboxId,commandId,contractId]
      );
      const b = binding.rows[0];
      if (!b || b.command_id !== commandId || b.state !== "CLAIMED" ||
          b.claim_owner !== workerId || b.claim_live !== true) {
        throw new CoordinationConflictError("DISPATCH_OUTBOX_CLAIM_NOT_CURRENT");
      }
      // Bind caller-supplied authority to the exact command accepted in the
      // database; a different scope with coincidentally matching owner/token
      // must never authorize this command's dispatch.
      if (b.command_scope_id !== scopeId || b.command_owner_id !== ownerId ||
          Number(b.command_fencing_generation) !== fencingGeneration ||
          b.command_authority_epoch !== authorityEpoch) {
        throw new CoordinationConflictError("DISPATCH_COMMAND_AUTHORITY_BINDING_MISMATCH");
      }
      if (b.outbox_contract_id !== contractId || b.command_contract_id !== contractId ||
          b.outbox_contract_version !== contractVersion || b.command_contract_version !== contractVersion ||
          b.outbox_contract_sha256 !== contractSha256 || b.command_contract_sha256 !== contractSha256 ||
          b.persisted_contract_version !== contractVersion || b.persisted_contract_sha256 !== contractSha256 ||
          b.approval_state !== "APPROVED" || !b.contract_document ||
          b.contract_destination_id !== b.destination_id || b.contract_operation !== b.operation) {
        throw new CoordinationBlockedError("DISPATCH_DESTINATION_CONTRACT_NOT_APPROVED_OR_BOUND");
      }
      const calculatedDigest = sha256(canonicalJson(b.contract_document));
      if (calculatedDigest !== contractSha256) {
        throw new CoordinationBlockedError("DISPATCH_DESTINATION_CONTRACT_DIGEST_MISMATCH");
      }
      try {
        const validated = validateDestinationContract(b.contract_document);
        assertContractAllowsAutonomousExecution(validated);
        if (validated.contractId !== contractId || validated.version !== contractVersion ||
            validated.destinationId !== b.destination_id || validated.operation !== b.operation) {
          throw new TypeError("DISPATCH_DESTINATION_CONTRACT_IDENTITY_MISMATCH");
        }
      } catch {
        throw new CoordinationBlockedError("DISPATCH_DESTINATION_CONTRACT_SCHEMA_INVALID");
      }
      if (b.fencing_mode === "MANUAL_ONLY") {
        throw new CoordinationBlockedError("DESTINATION_CONTRACT_MANUAL_ONLY");
      }
      const scope = await client.query(
        `SELECT current_owner_id,current_reservation_id,fencing_generation,authority_epoch,
                (lease_until > clock_timestamp()) AS lease_live
         FROM coordination_scopes WHERE scope_id=$1 FOR UPDATE`,
        [scopeId]
      );
      const row = scope.rows[0];
      if (!row || row.current_owner_id !== ownerId ||
          row.current_reservation_id !== b.command_reservation_id ||
          row.authority_epoch !== authorityEpoch ||
          Number(row.fencing_generation) !== fencingGeneration || row.lease_live !== true) {
        throw new CoordinationConflictError("STALE_FENCING_TOKEN_REJECTED");
      }
      // Persist the external-effect intent in the SAME transaction as the
      // final contract/authority gate. A caller may contact the provider only
      // after this transaction commits and receives this attemptId.
      const unresolved = await client.query(
        `SELECT attempt_id,state FROM dispatch_attempts
         WHERE outbox_id=$1 AND state IN ('INTENT','UNKNOWN','RECONCILING')
         FOR UPDATE`,
        [outboxId]
      );
      if (unresolved.rowCount) {
        throw new CoordinationBlockedError("DISPATCH_ATTEMPT_REQUIRES_RECONCILIATION");
      }
      const sequence = await client.query(
        "SELECT COALESCE(MAX(attempt_number),0)::int+1 AS next_attempt FROM dispatch_attempts WHERE outbox_id=$1",
        [outboxId]
      );
      const attemptId = randomUUID();
      await client.query(
        `INSERT INTO dispatch_attempts(
          attempt_id,outbox_id,attempt_number,worker_id,destination_id,operation,
          idempotency_key,payload_sha256,contract_id,contract_version,contract_sha256,
          fencing_generation,authority_epoch,authorization_generation,state)
         SELECT $1,o.outbox_id,$2,$3,o.destination_id,o.operation,o.idempotency_key,
                o.payload_sha256,$4,$5,$6,$7,$8,$9,'INTENT'
         FROM outbox o WHERE o.outbox_id=$10`,
        [attemptId,sequence.rows[0].next_attempt,workerId,b.outbox_contract_id,
          contractVersion,contractSha256,fencingGeneration,authorityEpoch,b.authorization_generation,outboxId]
      );
      await client.query(
        `INSERT INTO execution_events(event_id,correlation_id,event_type,aggregate_type,aggregate_id,
          authority_epoch,fencing_generation,evidence)
         VALUES($1,$2,'DISPATCH_ATTEMPT_INTENT_RECORDED','dispatch_attempt',$3,$4,$5,$6::jsonb)`,
        [randomUUID(),commandId,attemptId,authorityEpoch,fencingGeneration,
          JSON.stringify({outboxId,workerId,contractId,contractVersion,contractSha256})]
      );
      await client.query("COMMIT");
      return Object.freeze({authorized:true,attemptId,attemptNumber:sequence.rows[0].next_attempt,
        contractId,contractVersion,contractSha256,authorizationGeneration:Number(b.authorization_generation),destinationId:b.destination_id,
        operation:b.operation,fencingMode:b.fencing_mode});
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch {}
      throw error;
    } finally { client.release(); }
  }

  /**
   * Record a lost/ambiguous provider response. This never asserts success
   * and keeps the outbox blocked pending an authoritative reconciliation.
   */
  async markDispatchAttemptUnknown({attemptId,workerId,reason}) {
    if (!attemptId || !workerId || typeof reason !== "string" || !reason.trim()) {
      throw new TypeError("DISPATCH_ATTEMPT_UNKNOWN_INPUT_INVALID");
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const updated = await client.query(
        `UPDATE dispatch_attempts SET state='UNKNOWN'
         WHERE attempt_id=$1 AND worker_id=$2 AND state='INTENT'
         RETURNING outbox_id,attempt_number`,
        [attemptId,workerId]
      );
      if (updated.rowCount !== 1) throw new CoordinationConflictError("DISPATCH_ATTEMPT_NOT_CURRENT");
      await client.query(
        `UPDATE outbox SET state='BLOCKED',last_outcome_evidence=$2::jsonb,updated_at=clock_timestamp()
         WHERE outbox_id=$1`,
        [updated.rows[0].outbox_id,JSON.stringify({state:'UNKNOWN',reason})]
      );
      await client.query(
        `INSERT INTO execution_events(event_id,correlation_id,event_type,aggregate_type,aggregate_id,evidence)
         VALUES($1,$2,'DISPATCH_ATTEMPT_OUTCOME_UNKNOWN','dispatch_attempt',$3,$4::jsonb)`,
        [randomUUID(),attemptId,attemptId,JSON.stringify({outboxId:updated.rows[0].outbox_id,
          attemptNumber:updated.rows[0].attempt_number,reason})]
      );
      await client.query("COMMIT");
      return Object.freeze({attemptId,state:"UNKNOWN",retryAllowed:false});
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch {}
      throw error;
    } finally { client.release(); }
  }

  /**
   * Terminal outcomes require an explicitly configured system-of-record
   * verifier. Worker-supplied booleans or evidence digests are never sufficient.
   * Until a provider-specific verifier is configured, this method fails closed.
   */
  async verifyDispatchOutcome({attemptId,workerId,recoveryOwnership,outcome,evidenceReference}) {
    const allowed = new Set(["COMMITTED","NO_EFFECT","PARTIAL","CONFLICT"]);
    const recoveryMode = recoveryOwnership !== undefined && recoveryOwnership !== null;
    if (!attemptId || (!recoveryMode && !workerId) || !allowed.has(outcome) ||
        typeof evidenceReference !== "string" || !evidenceReference.trim()) {
      throw new TypeError("DISPATCH_OUTCOME_VERIFICATION_INPUT_INVALID");
    }
    if (!this.evidenceVerifier) throw new CoordinationBlockedError("AUTHORITATIVE_EVIDENCE_VERIFIER_NOT_CONFIGURED");
    if (recoveryMode) {
      const keys=["recoveryId","reconcilerId","generation","authorityEpoch"];
      if (keys.some(key=>recoveryOwnership[key]===undefined || recoveryOwnership[key]===null)) throw new TypeError("RECOVERY_OWNERSHIP_BINDING_REQUIRED");
      await this.assertRecoveryOwnershipCurrent({...recoveryOwnership,attemptId});
    }
    const readClient=await this.pool.connect();
    let attempt;
    try {
      const result=await readClient.query("SELECT a.attempt_id,a.state,a.worker_id,a.outbox_id,a.destination_id,a.operation,a.idempotency_key,a.payload_sha256,a.contract_id,a.contract_version,a.contract_sha256,a.fencing_generation,a.authority_epoch FROM dispatch_attempts a WHERE a.attempt_id=$1",[attemptId]);
      attempt=result.rows[0];
    } finally { readClient.release(); }
    if (!attempt || (!recoveryMode && attempt.worker_id!==workerId) ||
        (recoveryMode && attempt.authority_epoch!==recoveryOwnership.authorityEpoch) ||
        !["UNKNOWN","RECONCILING"].includes(attempt.state)) throw new CoordinationConflictError("DISPATCH_ATTEMPT_NOT_VERIFIABLE");
    const verified=await this.evidenceVerifier(Object.freeze({attempt:Object.freeze({...attempt}),outcome,evidenceReference,
      actor:recoveryMode ? Object.freeze({type:"RECONCILER",id:recoveryOwnership.reconcilerId}) : Object.freeze({type:"WORKER",id:workerId})}));
    if (!verified || verified.verified!==true || typeof verified.authorityId!=="string" || !verified.authorityId.trim() ||
        verified.reference!==evidenceReference || typeof verified.sha256!=="string" || !/^[a-f0-9]{64}$/.test(verified.sha256)) {
      throw new CoordinationBlockedError("AUTHORITATIVE_EVIDENCE_VERIFICATION_FAILED");
    }
    const client=await this.pool.connect();
    try {
      await client.query("BEGIN");
      const locked=await client.query("SELECT state,worker_id,outbox_id,destination_id,operation,idempotency_key,payload_sha256,contract_id,contract_version,contract_sha256,fencing_generation,authority_epoch FROM dispatch_attempts WHERE attempt_id=$1 FOR UPDATE",[attemptId]);
      const current=locked.rows[0];
      const sameActor=recoveryMode ? current && current.authority_epoch===recoveryOwnership.authorityEpoch : current && current.worker_id===workerId;
      const sameAttempt=sameActor && ["UNKNOWN","RECONCILING"].includes(current.state) && current.outbox_id===attempt.outbox_id &&
        current.destination_id===attempt.destination_id && current.operation===attempt.operation && current.idempotency_key===attempt.idempotency_key &&
        current.payload_sha256===attempt.payload_sha256 && current.contract_id===attempt.contract_id && current.contract_version===attempt.contract_version &&
        current.contract_sha256===attempt.contract_sha256 && Number(current.fencing_generation)===Number(attempt.fencing_generation) && current.authority_epoch===attempt.authority_epoch;
      if (!sameAttempt) throw new CoordinationConflictError("DISPATCH_ATTEMPT_CHANGED_DURING_VERIFICATION");
      if (recoveryMode) {
        const ownership=await client.query("SELECT reconciler_id,generation,authority_epoch,state,(lease_until > clock_timestamp()) AS lease_live FROM dispatch_recovery_ownership WHERE recovery_id=$1 AND attempt_id=$2 FOR UPDATE",[recoveryOwnership.recoveryId,attemptId]);
        const owner=ownership.rows[0];
        const control=await client.query("SELECT authority_epoch,operational_state FROM coordination_control WHERE singleton=TRUE FOR SHARE");
        if (!owner || owner.reconciler_id!==recoveryOwnership.reconcilerId || Number(owner.generation)!==recoveryOwnership.generation ||
            owner.authority_epoch!==recoveryOwnership.authorityEpoch || owner.state!=="ACTIVE" || owner.lease_live!==true ||
            control.rowCount!==1 || control.rows[0].authority_epoch!==recoveryOwnership.authorityEpoch || control.rows[0].operational_state!=="ACTIVE") {
          throw new CoordinationConflictError("RECOVERY_OWNERSHIP_NOT_CURRENT");
        }
      }
      const contract=await client.query("SELECT approval_state,version,contract_sha256,contract_document FROM destination_contracts WHERE contract_id=$1 FOR SHARE",[attempt.contract_id]);
      const contractRow=contract.rows[0];
      if (!contractRow || contractRow.approval_state!=="APPROVED" || contractRow.version!==attempt.contract_version || contractRow.contract_sha256!==attempt.contract_sha256) throw new CoordinationBlockedError("DISPATCH_OUTCOME_CONTRACT_NOT_CURRENT");
      const outboxState=outcome==="NO_EFFECT" ? "PENDING" : outcome;
      if (outcome==="NO_EFFECT" && contractRow.contract_document?.retryPolicy!=="retry-only-after-confirmed-no-effect") throw new CoordinationBlockedError("DESTINATION_CONTRACT_RETRY_POLICY_FORBIDS_AUTOMATIC_RETRY");
      const actor=recoveryMode ? {type:"RECONCILER",id:recoveryOwnership.reconcilerId} : {type:"WORKER",id:workerId};
      const evidence=JSON.stringify({authorityId:verified.authorityId,reference:verified.reference,sha256:verified.sha256,outcome,verifiedAt:new Date().toISOString(),actor});
      const updated=await client.query("UPDATE dispatch_attempts SET state=$2,finished_at=clock_timestamp(),provider_reference=$3,outcome_evidence=$4::jsonb WHERE attempt_id=$1 AND state IN ('UNKNOWN','RECONCILING') RETURNING outbox_id",[attemptId,outcome,verified.providerReference ?? null,evidence]);
      if (updated.rowCount!==1) throw new CoordinationConflictError("DISPATCH_ATTEMPT_FINALIZATION_RACE");
      const outbox=await client.query("UPDATE outbox SET state=$2,claim_owner=NULL,claim_until=NULL,next_attempt_at=CASE WHEN $2='PENDING' THEN clock_timestamp() ELSE next_attempt_at END,last_outcome_evidence=$3::jsonb,updated_at=clock_timestamp() WHERE outbox_id=$1 AND state IN ('BLOCKED','RECONCILING','DISPATCHING','CLAIMED')",[attempt.outbox_id,outboxState,JSON.stringify({state:outcome,attemptId,authorityId:verified.authorityId,reference:verified.reference,sha256:verified.sha256})]);
      if (outbox.rowCount!==1) throw new CoordinationConflictError("DISPATCH_OUTBOX_NOT_FINALIZABLE");
      await client.query("INSERT INTO execution_events(event_id,correlation_id,event_type,aggregate_type,aggregate_id,authority_epoch,fencing_generation,evidence) VALUES($1,$2,$3,'dispatch_attempt',$4,$5,$6,$7::jsonb)",[randomUUID(),attemptId,"DISPATCH_ATTEMPT_"+outcome,attemptId,attempt.authority_epoch,attempt.fencing_generation,JSON.stringify({outboxId:attempt.outbox_id,authorityId:verified.authorityId,reference:verified.reference,sha256:verified.sha256,retryAllowed:outcome==="NO_EFFECT",actor})]);
      await client.query("COMMIT");
      return Object.freeze({attemptId,outcome,verified:true,authorityId:verified.authorityId,evidenceReference:verified.reference,evidenceSha256:verified.sha256,terminalTransitionApplied:true,retryAllowed:outcome==="NO_EFFECT",reconciledBy:recoveryMode ? recoveryOwnership.reconcilerId : null});
    } catch(error) { try { await client.query("ROLLBACK"); } catch {} throw error; } finally { client.release(); }
  }

  async beginDispatchReconciliation({attemptId,workerId,reconciliationReference}) {
    if (!attemptId || !workerId || typeof reconciliationReference !== "string" ||
        !reconciliationReference.trim()) {
      throw new TypeError("DISPATCH_RECONCILIATION_INPUT_INVALID");
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const updated = await client.query(
        `UPDATE dispatch_attempts SET state='RECONCILING'
         WHERE attempt_id=$1 AND worker_id=$2 AND state IN ('INTENT','UNKNOWN')
         RETURNING outbox_id,attempt_number`,
        [attemptId,workerId]
      );
      if (updated.rowCount !== 1) throw new CoordinationConflictError("DISPATCH_ATTEMPT_NOT_RECONCILABLE");
      await client.query(
        `INSERT INTO execution_events(event_id,correlation_id,event_type,aggregate_type,aggregate_id,evidence)
         VALUES($1,$2,'DISPATCH_RECONCILIATION_STARTED','dispatch_attempt',$3,$4::jsonb)`,
        [randomUUID(),attemptId,attemptId,JSON.stringify({outboxId:updated.rows[0].outbox_id,
          attemptNumber:updated.rows[0].attempt_number,reconciliationReference})]
      );
      await client.query("COMMIT");
      return Object.freeze({attemptId,state:"RECONCILING",retryAllowed:false});
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch {}
      throw error;
    } finally { client.release(); }
  }


  /**
   * Read a persisted attempt and its immutable dispatch intent for a recovery
   * process. This lookup is independent of the original outbox claim/worker.
   */
  /**
   * Read-only operational snapshot for the recovery monitor. It exposes counts,
   * bounded recent metadata and review candidates; it never claims provider truth.
   */
  async getRecoveryOperationsSnapshot({limit=25}={}) {
    if (!Number.isSafeInteger(limit) || limit<1 || limit>100) {
      throw new TypeError("RECOVERY_MONITOR_LIMIT_INVALID");
    }
    const client=await this.pool.connect();
    let transactionOpen=false;
    try {
      await client.query("BEGIN READ ONLY");
      transactionOpen=true;
      const result=await client.query(
        `SELECT cc.authority_epoch,
          (SELECT COUNT(*)::int FROM dispatch_attempts a WHERE a.authority_epoch=cc.authority_epoch AND a.state='UNKNOWN') AS unknown_attempts,
          (SELECT COUNT(*)::int FROM dispatch_attempts a WHERE a.authority_epoch=cc.authority_epoch AND a.state='RECONCILING') AS reconciling_attempts,
          (SELECT COUNT(*)::int FROM dispatch_recovery_ownership ro WHERE ro.authority_epoch=cc.authority_epoch AND ro.state='ACTIVE' AND ro.lease_until>clock_timestamp()) AS active_recovery_leases,
          (SELECT COUNT(*)::int FROM dispatch_recovery_ownership ro WHERE ro.authority_epoch=cc.authority_epoch AND ro.state='ACTIVE' AND ro.lease_until<=clock_timestamp()) AS expired_recovery_leases,
          (SELECT COALESCE(MAX(ro.generation),0)::bigint FROM dispatch_recovery_ownership ro WHERE ro.authority_epoch=cc.authority_epoch) AS max_recovery_generation,
          (SELECT COUNT(*)::int FROM dispatch_attempts a WHERE a.authority_epoch=cc.authority_epoch AND a.state IN ('PARTIAL','CONFLICT','BLOCKED')) AS failed_or_conflicted,
          (SELECT COUNT(*)::int FROM dispatch_attempts a WHERE a.authority_epoch=cc.authority_epoch AND
            (a.state IN ('PARTIAL','CONFLICT','BLOCKED') OR
             (a.state='UNKNOWN' AND NOT EXISTS (SELECT 1 FROM dispatch_recovery_ownership ro
               WHERE ro.attempt_id=a.attempt_id AND ro.state='ACTIVE' AND ro.lease_until>clock_timestamp())) OR
             (a.state='RECONCILING' AND NOT EXISTS (SELECT 1 FROM dispatch_recovery_ownership ro
               WHERE ro.attempt_id=a.attempt_id AND ro.state='ACTIVE' AND ro.lease_until>clock_timestamp())))) AS human_review_count,
          (SELECT ROUND(AVG(EXTRACT(EPOCH FROM (a.finished_at-a.started_at))*1000))::bigint
             FROM dispatch_attempts a WHERE a.authority_epoch=cc.authority_epoch AND a.finished_at IS NOT NULL) AS avg_completion_ms,
          COALESCE((SELECT json_agg(row_to_json(recent)) FROM (
            SELECT a.attempt_id,a.state,a.destination_id,a.operation,a.started_at,a.finished_at,
              ROUND(EXTRACT(EPOCH FROM (COALESCE(a.finished_at,clock_timestamp())-a.started_at))*1000)::bigint AS duration_ms,
              latest.reconciler_id,latest.generation AS recovery_generation,latest.state AS recovery_lease_state,
              latest.lease_until,
              (a.state IN ('PARTIAL','CONFLICT','BLOCKED') OR
               (a.state IN ('UNKNOWN','RECONCILING') AND
                (latest.state IS DISTINCT FROM 'ACTIVE' OR latest.lease_until<=clock_timestamp()))) AS needs_human_review
            FROM dispatch_attempts a
            LEFT JOIN LATERAL (SELECT ro.reconciler_id,ro.generation,ro.state,ro.lease_until
              FROM dispatch_recovery_ownership ro WHERE ro.attempt_id=a.attempt_id
              ORDER BY ro.generation DESC LIMIT 1) latest ON TRUE
            WHERE a.authority_epoch=cc.authority_epoch
            ORDER BY a.started_at DESC,a.attempt_id ASC LIMIT $1
          ) recent),'[]'::json) AS recent_attempts
         FROM coordination_control cc WHERE cc.singleton=TRUE`,
        [limit]
      );
      const row=result.rows[0];
      if (!row) throw new CoordinationBlockedError("RECOVERY_MONITOR_AUTHORITY_NOT_INITIALIZED");
      await client.query("COMMIT");
      transactionOpen=false;
      return Object.freeze({...row,recent_attempts:Object.freeze(row.recent_attempts??[])});
    } catch (error) {
      if (transactionOpen) {
        try { await client.query("ROLLBACK"); } catch { /* preserve original failure */ }
      }
      throw error;
    } finally { client.release(); }
  }

  /**
   * Bounded deterministic discovery only; each candidate must still acquire
   * its own durable recovery lease before any readback/finalization.
   */
  async listRecoverableDispatchAttempts({authorityEpoch,limit=25}) {
    if (typeof authorityEpoch!=="string" || !authorityEpoch.trim() ||
        !Number.isSafeInteger(limit) || limit<1 || limit>100) {
      throw new TypeError("RECOVERY_DISCOVERY_INPUT_INVALID");
    }
    const client=await this.pool.connect();
    try {
      const result=await client.query(
        `SELECT a.attempt_id,a.authority_epoch,a.state
         FROM dispatch_attempts a
         JOIN coordination_control cc ON cc.singleton=TRUE
         WHERE a.authority_epoch=$1 AND cc.authority_epoch=$1
           AND cc.operational_state='ACTIVE'
           AND a.state IN ('UNKNOWN','RECONCILING')
         ORDER BY a.attempt_id ASC LIMIT $2`,
        [authorityEpoch,limit]
      );
      return Object.freeze(result.rows.map(row=>Object.freeze({...row})));
    } finally { client.release(); }
  }

  async getDispatchAttemptForRecovery({attemptId,authorityEpoch}) {
    if (!attemptId || !authorityEpoch) throw new TypeError("RECOVERY_ATTEMPT_LOOKUP_INPUT_INVALID");
    const client=await this.pool.connect();
    try {
      const result=await client.query(
        `SELECT a.attempt_id,a.state,a.worker_id,a.outbox_id,a.destination_id,a.operation,
                a.idempotency_key,a.payload_sha256,a.contract_id,a.contract_version,a.contract_sha256,
                a.fencing_generation,a.authority_epoch,o.payload
         FROM dispatch_attempts a JOIN outbox o ON o.outbox_id=a.outbox_id
         JOIN coordination_control cc ON cc.singleton=TRUE
         WHERE a.attempt_id=$1 AND a.authority_epoch=$2 AND cc.authority_epoch=$2
           AND cc.operational_state='ACTIVE' AND a.state IN ('UNKNOWN','RECONCILING')`,
        [attemptId,authorityEpoch]
      );
      const row=result.rows[0];
      if (!row) throw new CoordinationConflictError("DISPATCH_ATTEMPT_NOT_RECOVERABLE_OR_EPOCH_NOT_CURRENT");
      return Object.freeze({...row});
    } finally { client.release(); }
  }

  /**
   * Atomically acquires durable recovery ownership. Trusted identity
   * authorization is injected; lease arbitration uses PostgreSQL row locks
   * and database time, not worker clocks.
   */
  async acquireRecoveryOwnership({attemptId,recoveryId=randomUUID(),reconcilerId,
    authorizationRef,authorityEpoch,leaseMs}) {
    if (!attemptId || !recoveryId || !reconcilerId || !authorizationRef ||
        !authorityEpoch || !Number.isSafeInteger(leaseMs) || leaseMs <= 0) {
      throw new TypeError("RECOVERY_OWNERSHIP_INPUT_INVALID");
    }
    if (!this.recoveryAuthorizer) throw new CoordinationBlockedError("RECOVERY_AUTHORIZER_NOT_CONFIGURED");
    const authorization = await this.recoveryAuthorizer(Object.freeze({
      reconcilerId,authorizationRef,attemptId,authorityEpoch
    }));
    if (!authorization || authorization.authorized !== true ||
        typeof authorization.authorityId !== "string" || !authorization.authorityId.trim()) {
      throw new CoordinationBlockedError("RECONCILER_NOT_AUTHORIZED");
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const control = await client.query(
        "SELECT authority_epoch,operational_state FROM coordination_control WHERE singleton=TRUE FOR SHARE"
      );
      if (control.rowCount !== 1 || control.rows[0].operational_state !== "ACTIVE" ||
          control.rows[0].authority_epoch !== authorityEpoch) {
        throw new CoordinationBlockedError("RECOVERY_AUTHORITY_NOT_CURRENT");
      }
      const attemptResult = await client.query(
        "SELECT attempt_id,state,authority_epoch FROM dispatch_attempts WHERE attempt_id=$1 FOR UPDATE",
        [attemptId]
      );
      const attempt = attemptResult.rows[0];
      if (!attempt || !["INTENT","UNKNOWN","RECONCILING"].includes(attempt.state)) {
        throw new CoordinationConflictError("DISPATCH_ATTEMPT_NOT_RECOVERABLE");
      }
      if (attempt.authority_epoch !== authorityEpoch) {
        throw new CoordinationBlockedError("RECOVERY_ATTEMPT_EPOCH_MISMATCH");
      }
      const active = await client.query(
        "SELECT recovery_id,reconciler_id,generation,lease_until," +
        "(lease_until > clock_timestamp()) AS lease_live " +
        "FROM dispatch_recovery_ownership WHERE attempt_id=$1 AND state='ACTIVE' FOR UPDATE",
        [attemptId]
      );
      let generation = 1;
      if (active.rowCount) {
        const current = active.rows[0];
        if (current.lease_live) {
          throw new CoordinationConflictError(current.reconciler_id === reconcilerId
            ? "RECOVERY_OWNERSHIP_ALREADY_HELD" : "RECOVERY_OWNED_BY_LIVE_RECONCILER");
        }
        await client.query(
          "UPDATE dispatch_recovery_ownership SET state='EXPIRED',lease_until=NULL," +
          "released_at=clock_timestamp(),updated_at=clock_timestamp() WHERE recovery_id=$1 AND state='ACTIVE'",
          [current.recovery_id]
        );
        generation = Number(current.generation) + 1;
      } else {
        const prior = await client.query(
          "SELECT COALESCE(MAX(generation),0)::bigint AS generation " +
          "FROM dispatch_recovery_ownership WHERE attempt_id=$1",
          [attemptId]
        );
        generation = Number(prior.rows[0].generation) + 1;
      }
      if (!Number.isSafeInteger(generation) || generation <= 0) {
        throw new CoordinationBlockedError("RECOVERY_GENERATION_INVALID");
      }
      await client.query(
        "INSERT INTO dispatch_recovery_ownership(" +
        "recovery_id,attempt_id,reconciler_id,authorization_ref,authority_epoch,generation,state,lease_until) " +
        "VALUES($1,$2,$3,$4,$5,$6,'ACTIVE',clock_timestamp()+($7::bigint * interval '1 millisecond'))",
        [recoveryId,attemptId,reconcilerId,authorizationRef,authorityEpoch,generation,leaseMs]
      );
      await client.query(
        "UPDATE dispatch_attempts SET state='RECONCILING' " +
        "WHERE attempt_id=$1 AND state IN ('INTENT','UNKNOWN','RECONCILING')",
        [attemptId]
      );
      await client.query(
        "INSERT INTO execution_events(event_id,correlation_id,event_type,aggregate_type,aggregate_id," +
        "authority_epoch,evidence) VALUES($1,$2,'DISPATCH_RECOVERY_OWNERSHIP_ACQUIRED'," +
        "'dispatch_attempt',$3,$4,$5::jsonb)",
        [randomUUID(),attemptId,attemptId,authorityEpoch,
          JSON.stringify({recoveryId,reconcilerId,generation,authorizationRef,authorityId:authorization.authorityId})]
      );
      const lease = await client.query(
        "SELECT lease_until FROM dispatch_recovery_ownership WHERE recovery_id=$1",[recoveryId]
      );
      await client.query("COMMIT");
      return Object.freeze({recoveryId,attemptId,reconcilerId,authorityEpoch,
        generation,leaseUntil:lease.rows[0].lease_until,state:"ACTIVE",authorized:true});
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch {}
      throw error;
    } finally { client.release(); }
  }

  /** Checks lease, attempt state and authority epoch against PostgreSQL time. */
  async assertRecoveryOwnershipCurrent({recoveryId,attemptId,reconcilerId,generation,authorityEpoch}) {
    const client = await this.pool.connect();
    try {
      const result = await client.query(
        "SELECT ro.attempt_id,ro.reconciler_id,ro.generation,ro.authority_epoch,ro.state," +
        "(ro.lease_until > clock_timestamp()) AS lease_live,a.state AS attempt_state," +
        "cc.authority_epoch AS current_epoch,cc.operational_state " +
        "FROM dispatch_recovery_ownership ro JOIN dispatch_attempts a ON a.attempt_id=ro.attempt_id " +
        "JOIN coordination_control cc ON cc.singleton=TRUE WHERE ro.recovery_id=$1",
        [recoveryId]
      );
      const row=result.rows[0];
      if (!row || row.attempt_id!==attemptId || row.reconciler_id!==reconcilerId ||
          Number(row.generation)!==generation || row.authority_epoch!==authorityEpoch ||
          row.state!=="ACTIVE" || row.lease_live!==true || row.attempt_state!=="RECONCILING" ||
          row.current_epoch!==authorityEpoch || row.operational_state!=="ACTIVE") {
        throw new CoordinationConflictError("RECOVERY_OWNERSHIP_NOT_CURRENT");
      }
      return Object.freeze({current:true,recoveryId,attemptId,reconcilerId,generation,authorityEpoch});
    } finally { client.release(); }
  }

  /** Release is permitted only after the attempt has a terminal outcome. */
  async releaseRecoveryOwnership({recoveryId,attemptId,reconcilerId,generation}) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result=await client.query(
        "SELECT ro.state,ro.reconciler_id,ro.generation,a.state AS attempt_state " +
        "FROM dispatch_recovery_ownership ro JOIN dispatch_attempts a ON a.attempt_id=ro.attempt_id " +
        "WHERE ro.recovery_id=$1 AND ro.attempt_id=$2 FOR UPDATE OF ro,a",
        [recoveryId,attemptId]
      );
      const row=result.rows[0];
      if (!row || row.state!=="ACTIVE" || row.reconciler_id!==reconcilerId ||
          Number(row.generation)!==generation) {
        throw new CoordinationConflictError("RECOVERY_OWNERSHIP_NOT_CURRENT");
      }
      if (!["COMMITTED","NO_EFFECT","PARTIAL","CONFLICT","BLOCKED"].includes(row.attempt_state)) {
        throw new CoordinationBlockedError("RECOVERY_CANNOT_RELEASE_BEFORE_TERMINAL_OUTCOME");
      }
      await client.query(
        "UPDATE dispatch_recovery_ownership SET state='RELEASED',lease_until=NULL," +
        "released_at=clock_timestamp(),updated_at=clock_timestamp() WHERE recovery_id=$1",
        [recoveryId]
      );
      await client.query(
        "INSERT INTO execution_events(event_id,correlation_id,event_type,aggregate_type,aggregate_id,evidence) " +
        "VALUES($1,$2,'DISPATCH_RECOVERY_OWNERSHIP_RELEASED','dispatch_attempt',$3,$4::jsonb)",
        [randomUUID(),attemptId,attemptId,JSON.stringify({recoveryId,reconcilerId,generation})]
      );
      await client.query("COMMIT");
      return Object.freeze({recoveryId,state:"RELEASED"});
    } catch(error) {
      try { await client.query("ROLLBACK"); } catch {}
      throw error;
    } finally { client.release(); }
  }

  /**
   * Legacy compatibility guard. It can validate local authority only and must
   * never grant dispatch permission. Use lockDispatchForContract for the
   * contract-bound pre-effect gate.
   */
  async lockDispatchForAuthority() {
    throw new CoordinationBlockedError("DISPATCH_CONTRACT_GATE_REQUIRED");
  }

  async assertAuthorityCurrent({ scopeId, authorityEpoch, fencingGeneration, ownerId }) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const control = await client.query(
        "SELECT authority_epoch,operational_state FROM coordination_control WHERE singleton=TRUE FOR SHARE"
      );
      if (control.rowCount !== 1 || control.rows[0].operational_state !== "ACTIVE" ||
          control.rows[0].authority_epoch !== authorityEpoch) {
        throw new CoordinationBlockedError("DISPATCH_AUTHORITY_NOT_CURRENT");
      }
      const scope = await client.query(
        `SELECT current_owner_id,fencing_generation,authority_epoch,
                (lease_until > clock_timestamp()) AS lease_live
         FROM coordination_scopes WHERE scope_id=$1 FOR UPDATE`,
        [scopeId]
      );
      const row = scope.rows[0];
      if (!row || row.current_owner_id !== ownerId || row.authority_epoch !== authorityEpoch ||
          Number(row.fencing_generation) !== fencingGeneration || row.lease_live !== true) {
        throw new CoordinationConflictError("STALE_FENCING_TOKEN_REJECTED");
      }
      await client.query("COMMIT");
      return Object.freeze({authorityCurrent:true,dispatchAuthorized:false});
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch {}
      throw error;
    } finally { client.release(); }
  }
}
