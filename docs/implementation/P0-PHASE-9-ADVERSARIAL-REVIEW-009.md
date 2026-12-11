# Phase 9 — Adversarial Review of Phase 8 Assurance Remediation

Status: INTERNAL ADVERSARIAL REVIEW RECORDED; INDEPENDENT METHODOLOGICAL REVIEW NOT PERFORMED.

Branch: `feat/p0-blocker-resolution-isolated-001`
Reviewed GitHub-readback blobs:
- `src/p0/conformance-harness.mjs`: `f00cb1230cdb2b0610a99cd6c6654b86b7fedc9e`
- `tests/p0/conformance-harness.test.mjs`: `2014ed22f7a247d8cb0578821661979a765b6541`
- Phase 8 report: `33fa0a81917932f3e16d0c90f705c7e20deccbcd`

## Executive result

The Phase 8 changes correctly remove the two most important overclaims:
- A callback that merely echoes the submitted digest cannot produce `VERIFIED`.
- The report explicitly labels reviewer independence as `INDEPENDENCE_DECLARED_NOT_VERIFIED`.

No direct path was found in the reviewed implementation that emits `VERIFIED`; the only positive verifier label is `VERIFIER_ATTESTED`, paired with `ATTESTATION_ONLY_TRUST_NOT_ESTABLISHED`. The code also hard-codes `closureEligible:false`.

This is a code-reading adversarial review of the fetched branch snapshot. It is not an independent reviewer, a cryptographic test, a test execution, or an external identity/evidence-source audit.

## Findings

### P9-01 — MEDIUM: verifier callback remains an untrusted assertion boundary

The exported `verifyEvidenceAuthenticity(report, verifier)` accepts a callback supplied by its caller. A caller can fabricate a complete-shaped response, including source identifier, digest, verifier identifier and signature reference. The harness labels this only `VERIFIER_ATTESTED`, not `VERIFIED`, and states trust is not established. This is therefore not a current authenticity-proof bypass, but it means consumers must never treat `VERIFIER_ATTESTED` as trusted evidence.

Required next control:
- Keep the state non-authoritative.
- When a real verifier is introduced, inject it through controlled application configuration, not arbitrary request-level callbacks.
- Verify retrieved bytes, authoritative source identity, recomputed digest, cryptographic signature, key status/rotation/revocation and a signed result bound to run, commit, scenario, reference and payload.
- Add integration tests against the actual verifier and evidence store.

### P9-02 — MEDIUM: reviewer identity comparison is only string inequality

The harness rejects exact equality between `reviewerId` and `implementerId`, but does not resolve identities through a trusted identity provider or canonical subject IDs. Aliases, whitespace variants, case variants, or multiple accounts for one person may appear distinct. The report correctly says independence is NOT VERIFIED, so this is not a valid independence claim; it is a weakness in the declarative consistency check.

Required next control:
- Resolve both identities to immutable subject IDs through an authoritative identity provider.
- Bind role, organization, access history and review event to the immutable subject.
- Until then retain `INDEPENDENCE_DECLARED_NOT_VERIFIED` and do not use this field as an approval gate.

### P9-03 — LOW: evidence verifier function does not validate the full report envelope

The verifier function checks that `report.results` is an array, then relies on report fields and result fields for matching. It does not independently call `validateConformanceRun` or validate the report schema/run ID/commit format. Since its positive output is explicitly only an untrusted attestation, this does not create a VERIFIED path; however, it can produce misleading attestations for malformed caller-created objects.

Required next control:
- Accept only a branded/internal validated report object or revalidate the envelope before verifier invocation.
- Validate each evidence reference and digest before dispatch.
- Add negative tests for missing/invalid schema, run ID, commit SHA, evidence reference and digest.

### P9-04 — LOW: test suite validates expected labels, not trust-boundary implementation

The Phase 8 test cases assert that malformed or fabricated callback responses do not yield `VERIFIED`, and that reviewer independence remains unverified. They do not demonstrate retrieval of evidence bytes, cryptographic verification, authoritative identity resolution, or provider integration. This limitation is accurately disclosed in Phase 8 documentation.

Required next control:
- Keep the assurance scope labelled as unit-level contract tests.
- Add integration/negative tests only after the trusted verifier and identity provider are selected and implemented.

## Test evidence review

The fetched test file contains 15 top-level Node test cases. This Phase 9 activity inspected their source but did not execute them again. The Phase 8 report records a prior local isolated run of 15 passed, 0 failed, 0 skipped. No GitHub Actions or CI run is established by this review.

## Decision

- AUD7-01: REMEDIATED AT LABELING / CLAIM-CONTROL LEVEL ONLY. Trusted authenticity remains NOT VERIFIED.
- AUD7-02: REMEDIATED AT REPORTING / CLAIM-CONTROL LEVEL ONLY. Actual independence remains NOT VERIFIED.
- P9-01 and P9-02: OPEN hardening recommendations before any trusted verifier/identity integration.
- P9-03 and P9-04: LOW-priority hardening/integration requirements.
- Independent methodological review: PENDING.
- AUD9-01: OPEN / P0.
- AUD9-02: OPEN / P0.
- Database engine: NOT RATIFIED.
- No code change, deployment, production activation, credential use, paid provisioning, PR merge or main-branch modification was performed in Phase 9.

## Next action

Implement a small Phase 9 hardening slice for P9-03 (validate the envelope before verifier use) and add negative tests, then submit the resulting snapshot for genuinely independent methodological review. P9-01/P9-02 require real trusted external services and must not be simulated as proof.
