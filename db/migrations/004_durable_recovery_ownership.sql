-- AIO Hub / AUD9-02
-- Durable recovery ownership leases. This table coordinates reconcilers;
-- it does not authenticate principals or verify provider outcomes by itself.

BEGIN;

CREATE TABLE IF NOT EXISTS dispatch_recovery_ownership (
  recovery_id UUID PRIMARY KEY,
  attempt_id UUID NOT NULL REFERENCES dispatch_attempts(attempt_id),
  reconciler_id TEXT NOT NULL,
  authorization_ref TEXT NOT NULL,
  authority_epoch UUID NOT NULL,
  generation BIGINT NOT NULL CHECK (generation > 0),
  state TEXT NOT NULL CHECK (state IN ('ACTIVE','RELEASED','EXPIRED','REVOKED')),
  lease_until TIMESTAMPTZ,
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  released_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CHECK (
    (state = 'ACTIVE' AND lease_until IS NOT NULL AND released_at IS NULL)
    OR
    (state <> 'ACTIVE' AND lease_until IS NULL AND released_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS dispatch_recovery_one_active_per_attempt
  ON dispatch_recovery_ownership(attempt_id)
  WHERE state = 'ACTIVE';

CREATE INDEX IF NOT EXISTS dispatch_recovery_attempt_history
  ON dispatch_recovery_ownership(attempt_id, generation DESC);

COMMIT;
