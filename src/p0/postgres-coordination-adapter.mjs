import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";

export class CoordinationConflictError extends Error {
  constructor(code) { super(code); this.name = "CoordinationConflictError"; this.code = code; }
}
export class CoordinationBlockedError extends Error {
  constructor(code) { super(code); this.name = "CoordinationBlockedError"; this.code = code; }
}

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const required = (obj, keys) => keys.filter((k) => obj?.[k] === undefined || obj[k] === null || obj[k] === "");

export class PostgresCoordinationAdapter {
  constructor(pool) {
    if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL-compatible pool is required");
    this.pool = pool;
  }

  /**
   * Atomically accepts a command, obtains the current reservation generation,
   * persists the command and writes its outbox intent in one DB transaction.
   * No external effect is performed by this method.
   */
  async acceptAndReserve(input) {
    const missing = required(input, ["scopeId","ownerId","tenantId","operation","destinationId","authorizationRef"]);
    if (missing.length) throw new TypeError(`COMMAND_MISSING:${missing.join(",")}`);
    if (!Number.isSafeInteger(input.leaseMs) || input.leaseMs <= 0) throw new TypeError("LEASE_MS_INVALID");
    const payloadText = JSON.stringify(input.payload ?? {});
    const payloadDigest = sha256(payloadText);
    const commandId = input.commandId ?? randomUUID();
    const reservationId = randomUUID();
    const outboxId = randomUUID();
    const idempotencyKey = input.idempotencyKey ?? [input.tenantId,input.operation,commandId].map(encodeURIComponent).join(":");
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const control = await client.query(
        "SELECT authority_epoch, operational_state FROM coordination_control WHERE singleton = TRUE FOR SHARE"
      );
      if (control.rowCount !== 1) throw new CoordinationBlockedError("COORDINATION_CONTROL_NOT_INITIALIZED");
      if (control.rows[0].operational_state !== "ACTIVE") throw new CoordinationBlockedError("AUTHORITY_RESTORE_LOCKED");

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
      if (scope.current_reservation_id && new Date(scope.lease_until).getTime() > Date.now()) {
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
        `UPDATE reservations SET status='EXPIRED'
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
         fencing_generation,authority_epoch,idempotency_key,payload,payload_sha256,authorization_ref)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12)`,
        [commandId,input.tenantId,input.operation,input.scopeId,input.ownerId,reservationId,
          generation,control.rows[0].authority_epoch,idempotencyKey,payloadText,payloadDigest,input.authorizationRef]
      );
      await client.query(
        `INSERT INTO outbox(outbox_id,command_id,destination_id,operation,idempotency_key,payload,payload_sha256,state)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,'PENDING')`,
        [outboxId,commandId,input.destinationId,input.operation,idempotencyKey,payloadText,payloadDigest]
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
        payloadDigest,leaseUntil:reservation.rows[0].lease_until});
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

  async lockDispatchForAuthority({ scopeId, authorityEpoch, fencingGeneration, ownerId }) {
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
        "SELECT current_owner_id,fencing_generation,authority_epoch,lease_until FROM coordination_scopes WHERE scope_id=$1 FOR UPDATE",
        [scopeId]
      );
      const row = scope.rows[0];
      if (!row || row.current_owner_id !== ownerId || row.authority_epoch !== authorityEpoch ||
          Number(row.fencing_generation) !== fencingGeneration ||
          new Date(row.lease_until).getTime() <= Date.now()) {
        throw new CoordinationConflictError("STALE_FENCING_TOKEN_REJECTED");
      }
      await client.query("COMMIT");
      return true;
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch {}
      throw error;
    } finally { client.release(); }
  }
}
