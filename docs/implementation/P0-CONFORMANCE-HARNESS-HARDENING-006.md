# Conformance Harness Hardening — Phase 6

Status: IMPLEMENTATION PROPOSED IN ISOLATED PR; independent audit pending.
Branch: feat/p0-blocker-resolution-isolated-001
Scope: AUD9-01 / AUD9-02 evidence intake only.

## Changes

- Introduces the versioned envelope `aio.conformance.evidence/v1`.
- Requires a UUID run identity, 40-hex commit SHA, branch, environment and adapter version.
- Binds `metadata.sourceCommitSha` to the envelope commit SHA.
- Validates SHA-256 syntax for migration, adapter build and per-scenario evidence digests.
- Requires explicit reasons for submitted FAIL, INCONCLUSIVE and NOT_RUN results. Omitted scenarios are represented as NOT_RUN with RESULT_NOT_SUBMITTED.
- Requires diagnostic references for FAIL and INCONCLUSIVE.
- Requires reviewer/implementer identifiers to differ and an independence attestation.
- Adds an optional evidence verifier boundary. Without a verifier, evidence remains NOT_VERIFIED. A verifier must return a matching digest to mark an item VERIFIED.

## Assurance limits

- Syntax checks and matching identifiers do not authenticate the actual GitHub actor, build artifact, database, evidence store or reviewer identity.
- The reviewer attestation is a declaration, not cryptographic proof of independence.
- The verifier is an injected trust boundary; this phase does not implement a trusted evidence store or independently validate the verifier.
- A matching digest proves byte consistency only if the verifier actually fetched the referenced bytes from an authoritative source.
- Fixture PASS results remain claims. No real adapter, durable database, destination, crash/failover test, CI run or production test is established here.
- All 22 reported PASS results still do not close either P0 blocker.

## Validation

The updated unit suite covers schema/version, run provenance, commit binding, SHA-256 format, reviewer separation/attestation, reason and diagnostic requirements, duplicate/unknown scenarios, evidence-verifier outcomes, and non-automatic closure.

## Governance

- AUD9-01: OPEN / P0.
- AUD9-02: OPEN / P0.
- Database engine: NOT RATIFIED.
- PR remains draft and unmerged; main untouched.
- No paid infrastructure, credentials, production activation or external destination effects.
- Independent methodological audit and CEO homologation remain separate gates.
