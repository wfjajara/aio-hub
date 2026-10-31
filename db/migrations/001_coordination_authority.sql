-- AIO Hub / AUD9-01 + AUD9-02
-- PostgreSQL 18 reference migration. Apply only to isolated non-production DB.
-- A restore/failover must remain fail-closed until the authority epoch is
-- re-established through the documented recovery procedure.

BEGIN;

CREATE TABLE IF NOT EXISTS coordination_control (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  authority_epoch UUID NOT NULL,
  operational_state TEXT NOT NULL CHECK (operational_state IN ('ACTIVE','RESTORE_LOCKED')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  recovery_reference TEXT
);

CREATE TABLE IF NOT EXISTS coordination_scopes (
  scope_id TEXT PRIMARY KEY,
  fencing_generation BIGINT NOT NULL DEFAULT 0 CHECK (fencing_generation >= 0),
  current_reservation_id UUID,
  current_owner_id TEXT,
  lease_until TIMESTAMPTZ,
  authority_epoch UUID NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CHECK ((current_reservation_id IS NULL AND current_owner_id IS NULL AND lease_until IS NULL)
      OR (current_reservation_id IS NOT NULL AND current_owner_id IS NOT NULL AND lease_until IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS reservations (
  reservation_id UUID PRIMARY KEY,
  scope_id TEXT NOT NULL REFERENCES coordination_scopes(scope_id),
  owner_id TEXT NOT NULL,
  fencing_generation BIGINT NOT NULL CHECK (fencing_generation > 0),
  authority_epoch UUID NOT NULL,
  acquired_at TIMESTAMPTZ NOT NULL,
  lease_until TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE','EXPIRED','SUPERSEDED','RELEASED')),
  UNIQUE (scope_id, authority_epoch, fencing_generation)
);

CREATE UNIQUE INDEX IF NOT EXISTS reservations_one_active_per_scope
  ON reservations(scope_id) WHERE status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS commands (
  command_id UUID PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  scope_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  reservation_id UUID NOT NULL REFERENCES reservations(reservation_id),
  fencing_generation BIGINT NOT NULL,
  authority_epoch UUID NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  lease_ms BIGINT NOT NULL CHECK (lease_ms > 0),
  payload JSONB NOT NULL,
  payload_sha256 TEXT NOT NULL CHECK (payload_sha256 ~ '^[a-f0-9]{64}$'),
  authorization_ref TEXT NOT NULL,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE IF NOT EXISTS destination_contracts (
  contract_id UUID PRIMARY KEY,
  destination_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  version TEXT NOT NULL,
  owner_identity TEXT NOT NULL,
  approval_state TEXT NOT NULL CHECK (approval_state IN ('DRAFT','APPROVED','SUSPENDED','REVOKED')),
  fencing_mode TEXT NOT NULL CHECK (fencing_mode IN ('NATIVE_FENCING','IDEMPOTENCY_AND_READBACK','MANUAL_ONLY')),
  idempotency_scope TEXT NOT NULL,
  readback_authority TEXT NOT NULL,
  consistency_window_ms BIGINT NOT NULL CHECK (consistency_window_ms >= 0),
  unknown_outcome_policy TEXT NOT NULL CHECK (unknown_outcome_policy IN ('BLOCK_AND_RECONCILE','MANUAL_REVIEW')),
  contract_document_ref TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(destination_id, operation, version)
);

CREATE TABLE IF NOT EXISTS outbox (
  outbox_id UUID PRIMARY KEY,
  command_id UUID NOT NULL UNIQUE REFERENCES commands(command_id),
  destination_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  payload_sha256 TEXT NOT NULL CHECK (payload_sha256 ~ '^[a-f0-9]{64}$'),
  state TEXT NOT NULL CHECK (state IN ('PENDING','CLAIMED','DISPATCHING','RECONCILING','COMMITTED','NO_EFFECT','PARTIAL','UNKNOWN','CONFLICT','BLOCKED')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  claim_owner TEXT,
  claim_until TIMESTAMPTZ,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  last_outcome_evidence JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CHECK ((claim_owner IS NULL AND claim_until IS NULL) OR (claim_owner IS NOT NULL AND claim_until IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS outbox_dispatchable
  ON outbox(state, next_attempt_at, created_at)
  WHERE state IN ('PENDING','CLAIMED','RECONCILING');

CREATE TABLE IF NOT EXISTS execution_events (
  event_id UUID PRIMARY KEY,
  correlation_id UUID NOT NULL,
  event_type TEXT NOT NULL,
  aggregate_type TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  authority_epoch UUID,
  fencing_generation BIGINT,
  evidence JSONB NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS execution_events_correlation
  ON execution_events(correlation_id, occurred_at, event_id);

COMMIT;
