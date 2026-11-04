-- SEC-REV-001: monotonic contract authorization generations and atomic destination admission.
-- Forward-only; isolated/non-production databases only.
BEGIN;

ALTER TABLE destination_contracts
  ADD COLUMN IF NOT EXISTS authorization_generation BIGINT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS authorization_changed_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  ADD COLUMN IF NOT EXISTS authorization_change_reference TEXT;

ALTER TABLE dispatch_attempts
  ADD COLUMN IF NOT EXISTS authorization_generation BIGINT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='destination_contract_generation_positive') THEN
    ALTER TABLE destination_contracts ADD CONSTRAINT destination_contract_generation_positive
      CHECK (authorization_generation > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='dispatch_attempt_generation_positive') THEN
    ALTER TABLE dispatch_attempts ADD CONSTRAINT dispatch_attempt_generation_positive
      CHECK (authorization_generation IS NULL OR authorization_generation > 0);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS destination_effect_admissions (
  attempt_id UUID PRIMARY KEY REFERENCES dispatch_attempts(attempt_id),
  contract_id UUID NOT NULL REFERENCES destination_contracts(contract_id),
  contract_version TEXT NOT NULL,
  contract_sha256 TEXT NOT NULL CHECK (contract_sha256 ~ '^[0-9a-f]{64}$'),
  authorization_generation BIGINT NOT NULL CHECK (authorization_generation > 0),
  idempotency_key TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL CHECK (payload_sha256 ~ '^[0-9a-f]{64}$'),
  destination_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  admitted_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE OR REPLACE FUNCTION aio_revoke_destination_contract(
  p_contract_id UUID, p_expected_generation BIGINT, p_change_reference TEXT
) RETURNS BIGINT LANGUAGE plpgsql AS $$
DECLARE v_generation BIGINT;
BEGIN
  IF p_change_reference IS NULL OR btrim(p_change_reference) = '' THEN
    RAISE EXCEPTION 'REVOCATION_REFERENCE_REQUIRED';
  END IF;
  SELECT authorization_generation INTO v_generation
    FROM destination_contracts WHERE contract_id=p_contract_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'DESTINATION_CONTRACT_NOT_FOUND'; END IF;
  IF v_generation <> p_expected_generation THEN RAISE EXCEPTION 'REVOCATION_GENERATION_CONFLICT'; END IF;
  IF v_generation = 9223372036854775807 THEN RAISE EXCEPTION 'AUTHORIZATION_GENERATION_EXHAUSTED'; END IF;
  UPDATE destination_contracts
     SET authorization_generation=v_generation+1,
         approval_state='REVOKED', revoked_at=clock_timestamp(),
         authorization_changed_at=clock_timestamp(),
         authorization_change_reference=p_change_reference
   WHERE contract_id=p_contract_id;
  RETURN v_generation+1;
END $$;

-- Destination-side effect admission linearizes against revocation by taking
-- the same contract row lock and inserting the admission in one transaction.
-- A real external provider must implement equivalent enforcement itself.
CREATE OR REPLACE FUNCTION aio_admit_destination_effect(
  p_attempt_id UUID, p_contract_id UUID, p_contract_version TEXT,
  p_contract_sha256 TEXT, p_authorization_generation BIGINT
) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
DECLARE v_contract destination_contracts%ROWTYPE;
        v_attempt dispatch_attempts%ROWTYPE;
BEGIN
  SELECT * INTO v_contract FROM destination_contracts
    WHERE contract_id=p_contract_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'DESTINATION_CONTRACT_NOT_FOUND'; END IF;
  IF v_contract.approval_state <> 'APPROVED'
     OR v_contract.version <> p_contract_version
     OR v_contract.contract_sha256 <> p_contract_sha256
     OR v_contract.authorization_generation <> p_authorization_generation THEN
    RAISE EXCEPTION 'DESTINATION_AUTHORIZATION_REVOKED_OR_STALE';
  END IF;

  SELECT * INTO v_attempt FROM dispatch_attempts
    WHERE attempt_id=p_attempt_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'DISPATCH_ATTEMPT_NOT_FOUND'; END IF;
  IF v_attempt.contract_id <> p_contract_id
     OR v_attempt.contract_version <> p_contract_version
     OR v_attempt.contract_sha256 <> p_contract_sha256
     OR v_attempt.authorization_generation <> p_authorization_generation THEN
    RAISE EXCEPTION 'DISPATCH_PERMIT_BINDING_MISMATCH';
  END IF;

  INSERT INTO destination_effect_admissions(
    attempt_id,contract_id,contract_version,contract_sha256,authorization_generation,
    idempotency_key,payload_sha256,destination_id,operation
  ) VALUES (
    p_attempt_id,p_contract_id,p_contract_version,p_contract_sha256,p_authorization_generation,
    v_attempt.idempotency_key,v_attempt.payload_sha256,v_attempt.destination_id,v_attempt.operation
  ) ON CONFLICT (attempt_id) DO NOTHING;
  RETURN TRUE;
END $$;

COMMIT;
