# Provider Adapter Port — Safety Boundary

**Status:** IMPLEMENTED AS A PROVIDER-NEUTRAL PORT CONTRACT; NO REAL PROVIDER CONNECTED  
**Control:** AUD9-02 / P0

## Purpose
Define a common interface for a future external destination adapter without pretending that a test double or local implementation is a live integration.

## Required adapter methods
- `execute`: submit one operation using the exact idempotency key and fencing data required by the approved contract.
- `readback`: query the destination's authoritative system of record; transport success is not proof of commit.
- `verifyEvidence`: authenticate evidence provenance and source authority. A boolean supplied by an untrusted caller is not sufficient in production.

## Enforcement modes
- `DESTINATION_FENCING`: destination itself enforces monotonic fencing/authority tokens.
- `IDEMPOTENCY_AND_AUTHORITATIVE_READBACK`: permitted only when provider idempotency and authoritative readback are contractually defined and verified.
- `MANUAL_ONLY`: autonomous dispatch is blocked.

## Gate
The adapter identity must match the exact destination and operation in an APPROVED contract. Local checks do not create remote fencing. Missing, mismatched, or weak enforcement fails closed.

## Explicit non-claims
This port is not a provider integration, credential configuration, authentication implementation, network client, or proof of exactly-once execution. No external effects are performed by its validator. A real provider must be selected and its authoritative API, authentication, idempotency, fencing and readback semantics must be independently verified before implementation.
