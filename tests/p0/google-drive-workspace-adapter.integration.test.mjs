import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleWorkspaceAdapter } from "../../src/p0/google-workspace-adapter.mjs";
import { createGoogleDriveMetadataTransport } from "../../src/p0/google-drive-metadata-transport.mjs";

const metadata = {
  id: "drive-file-integration-1",
  name: "AIO Hub Evidence.txt",
  mimeType: "text/plain",
  modifiedTime: "2026-10-31T00:00:00.000Z",
  size: "42",
  webViewLink: "https://drive.google.com/file/d/drive-file-integration-1/view",
  parents: ["folder-aio"]
};
const fingerprint = "c".repeat(64);
const scopes = ["https://www.googleapis.com/auth/drive.metadata.readonly"];

function contract() {
  return {
    contractId: "gw-drive-readonly-integration-001",
    approvalState: "APPROVED",
    destinationId: "google-workspace:drive",
    operation: "list-files",
    readbackAuthorityId: "google-drive",
    requiredScopes: scopes
  };
}

function client() {
  return {
    async listFiles(args) { return { files: [metadata], nextPageToken: null, args }; },
    async getFileMetadata() { return metadata; },
    async readback({ fileId, expectedMetadataSha256 } = {}) {
      return {
        verified: fileId === metadata.id &&
          (expectedMetadataSha256 === undefined || expectedMetadataSha256 === fingerprint),
        authorityId: "google-drive",
        metadataSha256: fingerprint,
        file: metadata
      };
    },
    async mutate() { throw new Error("GOOGLE_DRIVE_READ_ONLY_CLIENT_MUTATIONS_BLOCKED"); }
  };
}

test("Google Workspace adapter executes a real Drive metadata transport in read-only mode", async () => {
  const transport = createGoogleDriveMetadataTransport(client());
  const adapter = createGoogleWorkspaceAdapter({
    transport,
    service: "drive",
    operation: "list-files",
    approvedContract: contract()
  });

  const listed = await adapter.execute({ query: "trashed = false", pageSize: 10 });
  assert.equal(listed.files[0].id, metadata.id);
  assert.equal(listed.args.pageSize, 10);
  assert.equal(adapter.mode, "READ_ONLY");
  assert.deepEqual(adapter.requiredScopes, scopes);
});

test("adapter readback and evidence verification use the Drive authority", async () => {
  const transport = createGoogleDriveMetadataTransport(client());
  const adapter = createGoogleWorkspaceAdapter({
    transport,
    service: "drive",
    operation: "list-files",
    approvedContract: contract()
  });
  const snapshot = await transport.createEvidence(metadata, "drive://file/drive-file-integration-1");
  const verified = await adapter.verifyEvidence(snapshot);
  assert.equal(verified.verified, true);
  assert.equal(verified.authorityId, "google-drive");
  assert.equal(verified.fileId, metadata.id);
  assert.equal(verified.sha256, fingerprint);
});

test("integrated Google Drive adapter cannot mutate files", async () => {
  const transport = createGoogleDriveMetadataTransport(client());
  const adapter = createGoogleWorkspaceAdapter({
    transport,
    service: "drive",
    operation: "list-files",
    approvedContract: contract()
  });
  await assert.rejects(adapter.execute({ action: "delete", fileId: metadata.id }),
    /MUTATIONS_BLOCKED/);
});
