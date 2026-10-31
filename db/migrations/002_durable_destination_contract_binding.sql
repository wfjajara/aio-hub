-- AIO Hub / AUD9-02
-- Forward-only migration: immutable, versioned destination contract binding.
-- Apply only to an isolated non-production database.

BEGIN;

ALTER TABLE destination_contracts
  ADD COLUMN IF NOT EXISTS contract_document JSONB,
  ADD COLUMN IF NOT EXISTS contract_sha256 TEXT,
  ADD COLUMN IF NOT EXISTS approval_reference TEXT,
  ADD COLUMN IF NOT EXISTS approved_by TEXT,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ;

ALTER TABLE commands
  ADD COLUMN IF NOT EXISTS contract_id UUID,
  ADD COLUMN IF NOT EXISTS contract_version TEXT,
  ADD COLUMN IF NOT EXISTS contract_sha256 TEXT;

ALTER TABLE outbox
  ADD COLUMN IF NOT EXISTS contract_id UUID,
  ADD COLUMN IF NOT EXISTS contract_version TEXT,
  ADD COLUMN IF NOT EXISTS contract_sha256 TEXT;

ALTER TABLE destination_contracts
  ADD CONSTRAINT destination_contract_digest_format
  CHECK (contract_sha256 IS NULL OR contract_sha256 ~ '^[a-f0-9]{64}$');

ALTER TABLE commands
  ADD CONSTRAINT commands_contract_binding_complete
  CHECK (
    (contract_id IS NULL AND contract_version IS NULL AND contract_sha256 IS NULL)
    OR
    (contract_id IS NOT NULL AND contract_version IS NOT NULL AND contract_sha256 ~ '^[a-f0-9]{64}$')
  );

ALTER TABLE outbox
  ADD CONSTRAINT outbox_contract_binding_complete
  CHECK (
    (contract_id IS NULL AND contract_version IS NULL AND contract_sha256 IS NULL)
    OR
    (contract_id IS NOT NULL AND contract_version IS NOT NULL AND contract_sha256 ~ '^[a-f0-9]{64}$')
  );

CREATE INDEX IF NOT EXISTS destination_contracts_dispatch_lookup
  ON destination_contracts(destination_id, operation, version, approval_state);

COMMIT;
