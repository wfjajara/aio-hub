-- AIO Hub / AUD9-02
-- Durable external-effect attempt ledger. This records intent and uncertainty;
-- it does not claim atomicity with a remote provider.

BEGIN;

CREATE TABLE IF NOT EXISTS dispatch_attempts (
  attempt_id UUID PRIMARY KEY,
  outbox_id UUID NOT NULL REFERENCES outbox(outbox_id),
  attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),
  worker_id TEXT NOT NULL,
  destination_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL CHECK (payload_sha256 ~ '^[a-f0-9]{64}$'),
  contract_id UUID NOT NULL REFERENCES destination_contracts(contract_id),
  contract_version TEXT NOT NULL,
  contract_sha256 TEXT NOT NULL CHECK (contract_sha256 ~ '^[a-f0-9]{64}$'),
  fencing_generation BIGINT NOT NULL CHECK (fencing_generation > 0),
  authority_epoch UUID NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('INTENT','UNKNOWN','RECONCILING','COMMITTED','NO_EFFECT','PARTIAL','CONFLICT','BLOCKED')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  finished_at TIMESTAMPTZ,
  provider_reference TEXT,
  outcome_evidence JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(outbox_id, attempt_number),
  CHECK (
    (state IN ('INTENT','UNKNOWN','RECONCILING') AND finished_at IS NULL)
    OR
    (state IN ('COMMITTED','NO_EFFECT','PARTIAL','CONFLICT','BLOCKED') AND finished_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS dispatch_attempts_one_unresolved_per_outbox
  ON dispatch_attempts(outbox_id)
  WHERE state IN ('INTENT','UNKNOWN','RECONCILING');

CREATE INDEX IF NOT EXISTS dispatch_attempts_outbox_history
  ON dispatch_attempts(outbox_id, attempt_number DESC);

COMMIT;
