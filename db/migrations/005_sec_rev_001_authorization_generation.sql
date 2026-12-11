-- SEC-REV-001: monotonic contract authorization generations and atomic destination admission.
-- Fail-closed: input validation, legacy-attempt backfill, append-only revocation audit.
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

-- Backfill legacy attempts to the contract generation before enforcing NOT NULL.
UPDATE dispatch_attempts da
   SET authorization_generation = dc.authorization_generation
  FROM destination_contracts dc
 WHERE da.contract_id = dc.contract_id
   AND da.authorization_generation IS NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM dispatch_attempts WHERE authorization_generation IS NULL) THEN
    RAISE EXCEPTION 'SEC_REV_001_LEGACY_ATTEMPT_GENERATION_BACKFILL_INCOMPLETE';
  END IF;
END $$;

ALTER TABLE dispatch_attempts
  ALTER COLUMN authorization_generation SET NOT NULL;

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

CREATE TABLE IF NOT EXISTS destination_contract_revocation_events (
  event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id UUID NOT NULL REFERENCES destination_contracts(contract_id),
  previous_generation BIGINT NOT NULL CHECK (previous_generation > 0),
  new_generation BIGINT NOT NULL CHECK (new_generation > previous_generation),
  change_reference TEXT NOT NULL CHECK (btrim(change_reference) <> ''),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE OR REPLACE FUNCTION aio_reject_revocation_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'REVOCATION_AUDIT_EVENTS_ARE_APPEND_ONLY';
END;
$$;

DROP TRIGGER IF EXISTS destination_contract_revocation_events_immutable
  ON destination_contract_revocation_events;
CREATE TRIGGER destination_contract_revocation_events_immutable
  BEFORE UPDATE OR DELETE ON destination_contract_revocation_events
  FOR EACH ROW EXECUTE FUNCTION aio_reject_revocation_event_mutation();

CREATE OR REPLACE FUNCTION aio_revoke_destination_contract(
  p_contract_id UUID, p_expected_generation BIGINT, p_change_reference TEXT
) RETURNS BIGINT LANGUAGE plpgsql AS $$
DECLARE v_generation BIGINT;
BEGIN
  IF p_contract_id IS NULL OR p_expected_generation IS NULL OR p_expected_generation <= 0 THEN
    RAISE EXCEPTION 'REVOCATION_INPUT_INVALID';
  END IF;
  IF p_change_reference IS NULL OR btrim(p_change_reference) = '' THEN
    RAISE EXCEPTION 'REVOCATION_REFERENCE_REQUIRED';
  END IF;
  SELECT authorization_generation INTO v_generation
    FROM destination_contracts WHERE contract_id=p_contract_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'DESTINATION_CONTRACT_NOT_FOUND'; END IF;
  IF v_generation IS DISTINCT FROM p_expected_generation THEN
    RAISE EXCEPTION 'REVOCATION_GENERATION_CONFLICT';
  END IF;
  IF v_generation = 9223372036854775807 THEN
    RAISE EXCEPTION 'AUTHORIZATION_GENERATION_EXHAUSTED';
  END IF;

  UPDATE destination_contracts
     SET authorization_generation=v_generation+1,
         approval_state='REVOKED', revoked_at=clock_timestamp(),
         authorization_changed_at=clock_timestamp(),
         authorization_change_reference=p_change_reference
   WHERE contract_id=p_contract_id;

  INSERT INTO destination_contract_revocation_events(
    contract_id,previous_generation,new_generation,change_reference
  ) VALUES (p_contract_id,v_generation,v_generation+1,p_change_reference);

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
  IF p_attempt_id IS NULL OR p_contract_id IS NULL OR
     p_contract_version IS NULL OR p_contract_sha256 IS NULL OR
     p_authorization_generation IS NULL OR p_authorization_generation <= 0 THEN
    RAISE EXCEPTION 'DESTINATION_ADMISSION_INPUT_INVALID';
  END IF;

  SELECT * INTO v_contract FROM destination_contracts
    WHERE contract_id=p_contract_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'DESTINATION_CONTRACT_NOT_FOUND'; END IF;

  IF v_contract.approval_state IS DISTINCT FROM 'APPROVED'
     OR v_contract.version IS DISTINCT FROM p_contract_version
     OR v_contract.contract_sha256 IS DISTINCT FROM p_contract_sha256
     OR v_contract.authorization_generation IS DISTINCT FROM p_authorization_generation THEN
    RAISE EXCEPTION 'DESTINATION_AUTHORIZATION_REVOKED_OR_STALE';
  END IF;

  SELECT * INTO v_attempt FROM dispatch_attempts
    WHERE attempt_id=p_attempt_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'DISPATCH_ATTEMPT_NOT_FOUND'; END IF;

  IF v_attempt.state IS DISTINCT FROM 'INTENT'
     OR v_attempt.contract_id IS DISTINCT FROM p_contract_id
     OR v_attempt.contract_version IS DISTINCT FROM p_contract_version
     OR v_attempt.contract_sha256 IS DISTINCT FROM p_contract_sha256
     OR v_attempt.authorization_generation IS DISTINCT FROM p_authorization_generation
     OR v_attempt.destination_id IS DISTINCT FROM v_contract.destination_id
     OR v_attempt.operation IS DISTINCT FROM v_contract.operation THEN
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
