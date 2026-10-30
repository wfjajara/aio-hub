import test from "node:test";
import assert from "node:assert/strict";
import { ConflictError } from "../../src/p0/reference-model.mjs";
import {
  validateDestinationContract, bindEvidenceToExecution, verifyBoundEvidence,
  assertContractAllowsAutonomousExecution, DESTINATION_CONTRACT_REQUIRED_FIELDS
} from "../../src/p0/destination-contract.mjs";

const contract = Object.fromEntries(DESTINATION_CONTRACT_REQUIRED_FIELDS.map((field) => [field, "x"]));
Object.assign(contract, {
  contractId: "dc-1", version: "1.0.0", destinationId: "billing-api",
  operation: "create-invoice", systemOfRecord: "billing-ledger",
  readbackAuthorityId: "billing-ledger-readback", maxReadbackWindowMs: 30000,
  auditRetentionDays: 365, approvalState: "APPROVED"
});
const execution = {
  idempotencyKey: "tenant-a:create-invoice:cmd-1",
  payloadDigest: "sha256:abc", correlationId: "corr-1"
};
const evidence = {
  authorityId: "billing-ledger-readback", destinationId: "billing-api",
  operation: "create-invoice", idempotencyKey: execution.idempotencyKey,
  payloadDigest: execution.payloadDigest, correlationId: execution.correlationId,
  observedAt: "2026-10-30T15:00:00.000Z", outcome: "CONFIRMED_COMMITTED",
  authorityRecordId: "ledger-record-99",
  provenance: { source: "readback-adapter", requestId: "read-99" }
};

test("validates a complete operation-specific DestinationContract", () => {
  assert.equal(validateDestinationContract(contract).contractId, "dc-1");
});

test("rejects a contract missing operation-specific fields", () => {
  const incomplete = { ...contract };
  delete incomplete.readbackQueryId;
  assert.throws(() => validateDestinationContract(incomplete), /DESTINATION_CONTRACT_MISSING/);
});

test("rejects invalid readback window and retention", () => {
  assert.throws(() => validateDestinationContract({ ...contract, maxReadbackWindowMs: -1 }), /maxReadbackWindowMs/);
  assert.throws(() => validateDestinationContract({ ...contract, auditRetentionDays: 0 }), /auditRetentionDays/);
});

test("autonomous execution requires an approved contract", () => {
  assert.equal(assertContractAllowsAutonomousExecution(contract), true);
  assert.throws(() => assertContractAllowsAutonomousExecution({ ...contract, approvalState: "DRAFT" }), ConflictError);
});

test("binds evidence to authority, destination, operation and exact execution intent", () => {
  const bound = bindEvidenceToExecution({ contract, execution, evidence });
  assert.equal(bound.authenticity, "NOT_VERIFIED");
  assert.equal(bound.authorityRecordId, "ledger-record-99");
});

test("rejects evidence from a different authority or execution intent", () => {
  assert.throws(() => bindEvidenceToExecution({
    contract, execution, evidence: { ...evidence, authorityId: "untrusted-source" }
  }), /EVIDENCE_BINDING_MISMATCH:authorityId/);
  assert.throws(() => bindEvidenceToExecution({
    contract, execution, evidence: { ...evidence, payloadDigest: "sha256:other" }
  }), /EVIDENCE_BINDING_MISMATCH:payloadDigest/);
});

test("rejects incomplete or malformed evidence", () => {
  const incomplete = { ...evidence };
  delete incomplete.authorityRecordId;
  assert.throws(() => bindEvidenceToExecution({ contract, execution, evidence: incomplete }), /EVIDENCE_MISSING/);
  assert.throws(() => bindEvidenceToExecution({
    contract, execution, evidence: { ...evidence, observedAt: "not-a-date" }
  }), /EVIDENCE_INVALID_OBSERVED_AT/);
});

test("structural binding alone never marks evidence authentic", () => {
  const bound = bindEvidenceToExecution({ contract, execution, evidence });
  assert.throws(() => verifyBoundEvidence({ boundEvidence: bound }), /VERIFIER_REQUIRED/);
});

test("configured verifier must explicitly approve evidence", async () => {
  const bound = bindEvidenceToExecution({ contract, execution, evidence });
  await assert.rejects(
    verifyBoundEvidence({ boundEvidence: bound, verifier: async () => false }),
    /VERIFICATION_FAILED/
  );
  const verified = await verifyBoundEvidence({ boundEvidence: bound, verifier: async () => true });
  assert.equal(verified.authenticity, "VERIFIED_BY_CONFIGURED_VERIFIER");
});
