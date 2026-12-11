import test from "node:test";
import assert from "node:assert/strict";
import {
  createGoogleWorkspaceAdapter, assertGoogleWorkspaceScopesGranted
} from "../../src/p0/google-workspace-adapter.mjs";

const calls = [];
const transport = {
  read: async (x) => (calls.push(["read", x]), { items: [] }),
  mutate: async (x) => (calls.push(["mutate", x]), { accepted: true }),
  readback: async (x) => (calls.push(["readback", x]), { result: "OUTCOME_UNKNOWN" }),
  verifyEvidence: async (x) => (calls.push(["verifyEvidence", x]), false)
};
const contract = (overrides = {}) => ({
  contractId: "gw-drive-read-001", approvalState: "APPROVED",
  destinationId: "google-workspace:drive", operation: "list-files",
  readbackAuthorityId: "google-drive", requiredScopes: ["https://www.googleapis.com/auth/drive.metadata.readonly"],
  ...overrides
});

test("creates a read-only Google Drive adapter with explicit scope", async () => {
  const adapter = createGoogleWorkspaceAdapter({
    transport, service: "drive", operation: "list-files",
    approvedContract: contract()
  });
  assert.equal(adapter.providerId, "google-workspace");
  assert.deepEqual(adapter.requiredScopes, ["https://www.googleapis.com/auth/drive.metadata.readonly"]);
  await adapter.execute({ query: "name contains 'report'" });
  assert.equal(calls.at(-1)[0], "read");
});
test("rejects unsupported service, missing contract and missing scopes", () => {
  assert.throws(() => createGoogleWorkspaceAdapter({
    transport, service: "sheets", operation: "read", approvedContract: contract()
  }), /SERVICE_UNSUPPORTED/);
  assert.throws(() => createGoogleWorkspaceAdapter({
    transport, service: "drive", operation: "list-files",
    approvedContract: contract({ approvalState: "DRAFT" })
  }), /APPROVED_CONTRACT_REQUIRED/);
  assert.throws(() => createGoogleWorkspaceAdapter({
    transport, service: "drive", operation: "list-files",
    approvedContract: contract({ requiredScopes: [] })
  }), /EXPLICIT_SCOPES_REQUIRED/);
});
test("requires a distinct approval for mutation mode", () => {
  assert.throws(() => createGoogleWorkspaceAdapter({
    transport, service: "drive", operation: "delete-file",
    mode: "MUTATION_APPROVAL_REQUIRED",
    approvedContract: contract({ operation: "delete-file" })
  }), /MUTATION_APPROVAL_REQUIRED/);
});
test("mutation requires approval bound to exact contract and operation", async () => {
  const adapter = createGoogleWorkspaceAdapter({
    transport, service: "drive", operation: "delete-file",
    mode: "MUTATION_APPROVAL_REQUIRED",
    approvedContract: contract({ operation: "delete-file" }),
    approval: { status: "APPROVED", contractId: "gw-drive-read-001",
      operation: "delete-file", reference: "CEO-APPROVAL-001" }
  });
  await adapter.execute({ fileId: "file-123" });
  assert.equal(calls.at(-1)[0], "mutate");
  assert.equal(calls.at(-1)[1].approvalRef, "CEO-APPROVAL-001");
});
test("rejects missing granted OAuth scopes", () => {
  const adapter = createGoogleWorkspaceAdapter({
    transport, service: "drive", operation: "list-files", approvedContract: contract()
  });
  assert.throws(() => assertGoogleWorkspaceScopesGranted(adapter, []), (error) => {
    assert.equal(error.code, "GOOGLE_WORKSPACE_REQUIRED_SCOPE_NOT_GRANTED");
    assert.deepEqual(error.missingScopes, contract().requiredScopes);
    return true;
  });
  assert.equal(assertGoogleWorkspaceScopesGranted(adapter, contract().requiredScopes), true);
});
test("readback and evidence verification stay separate from execution", async () => {
  const adapter = createGoogleWorkspaceAdapter({
    transport, service: "drive", operation: "list-files", approvedContract: contract()
  });
  await adapter.readback({ correlationId: "corr-1" });
  await adapter.verifyEvidence({ source: "test" });
  assert.deepEqual(calls.slice(-2).map((x) => x[0]), ["readback", "verifyEvidence"]);
});
