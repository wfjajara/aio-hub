import test from "node:test";
import assert from "node:assert/strict";
import {
  validateProviderAdapter, assertProviderAdapterCanDispatch
} from "../../src/p0/provider-adapter-port.mjs";

const methods = {
  execute: async () => ({ accepted: true }),
  readback: async () => ({ outcome: "OUTCOME_UNKNOWN" }),
  verifyEvidence: async () => false
};
const contract = {
  destinationId: "external-system", operation: "write-record",
  approvalState: "APPROVED", fencingEnforcement: "DESTINATION_ENFORCED",
  idempotencyScope: "tenant-operation-key", readbackAuthorityId: "system-of-record"
};
const adapter = (overrides = {}) => ({
  ...methods, providerId: "provider-x", destinationId: "external-system",
  operation: "write-record", enforcementMode: "DESTINATION_FENCING",
  supportsIdempotency: true, ...overrides
});

test("validates a complete provider adapter port", () => {
  assert.equal(validateProviderAdapter(adapter()).providerId, "provider-x");
});
test("rejects missing provider methods", () => {
  assert.throws(() => validateProviderAdapter(adapter({ execute: undefined })), /METHOD_REQUIRED:execute/);
});
test("rejects missing identity and unknown enforcement mode", () => {
  assert.throws(() => validateProviderAdapter(adapter({ providerId: "" })), /IDENTITY_REQUIRED/);
  assert.throws(() => validateProviderAdapter(adapter({ enforcementMode: "LOCAL_ONLY" })), /ENFORCEMENT_MODE_INVALID/);
});
test("rejects idempotency-and-readback mode without declared idempotency", () => {
  assert.throws(() => validateProviderAdapter(adapter({
    enforcementMode: "IDEMPOTENCY_AND_AUTHORITATIVE_READBACK", supportsIdempotency: false
  })), /IDEMPOTENCY_REQUIRED/);
});
test("allows only a matching approved destination contract with destination fencing", () => {
  assert.equal(assertProviderAdapterCanDispatch(adapter(), contract).allowed, true);
  assert.throws(() => assertProviderAdapterCanDispatch(adapter(), {
    ...contract, fencingEnforcement: "APPLICATION_ONLY"
  }), /FENCING_CONTRACT_MISMATCH/);
});
test("blocks manual-only, unapproved and mismatched destinations", () => {
  assert.throws(() => assertProviderAdapterCanDispatch(adapter({ enforcementMode: "MANUAL_ONLY" }), contract), /DISPATCH_BLOCKED/);
  assert.throws(() => assertProviderAdapterCanDispatch(adapter(), { ...contract, approvalState: "DRAFT" }), /DISPATCH_BLOCKED/);
  assert.throws(() => assertProviderAdapterCanDispatch(adapter(), { ...contract, destinationId: "other" }), /TARGET_MISMATCH/);
});
test("idempotency plus readback mode requires contract readback authority", () => {
  const candidate = adapter({ enforcementMode: "IDEMPOTENCY_AND_AUTHORITATIVE_READBACK" });
  assert.equal(assertProviderAdapterCanDispatch(candidate, {
    ...contract, fencingEnforcement: "IDEMPOTENCY_AND_READBACK"
  }).allowed, true);
  assert.throws(() => assertProviderAdapterCanDispatch(candidate, {
    ...contract, readbackAuthorityId: "NONE"
  }), /READBACK_CONTRACT_MISMATCH/);
});
