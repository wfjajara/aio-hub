import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleDriveMetadataTransport } from "../../src/p0/google-drive-metadata-transport.mjs";

const file = {
  id: "drive-file-1", name: "Readme.txt", mimeType: "text/plain",
  modifiedTime: "2026-10-31T00:00:00.000Z", size: "12",
  webViewLink: "https://drive.google.com/file/d/drive-file-1/view",
  parents: ["folder-1"]
};
function fakeClient(overrides = {}) {
  return {
    listFiles: async (args) => ({ files: [file], args }),
    getFileMetadata: async () => file,
    readback: async ({ expectedMetadataSha256 } = {}) => ({
      verified: expectedMetadataSha256 === undefined ||
        expectedMetadataSha256 === "a".repeat(64),
      authorityId: "google-drive",
      metadataSha256: "a".repeat(64),
      file
    }),
    mutate: async () => { throw new Error("GOOGLE_DRIVE_READ_ONLY_CLIENT_MUTATIONS_BLOCKED"); },
    ...overrides
  };
}

test("bridges AIO adapter read operation to Drive metadata listing", async () => {
  const transport = createGoogleDriveMetadataTransport(fakeClient());
  const result = await transport.read({ query: "trashed = false", pageSize: 25 });
  assert.equal(result.files[0].id, file.id);
  assert.equal(result.args.query, "trashed = false");
});
test("rejects mutation through the Drive bridge", async () => {
  const transport = createGoogleDriveMetadataTransport(fakeClient());
  await assert.rejects(transport.mutate(), /MUTATIONS_BLOCKED/);
});
test("verifies evidence only after authoritative metadata readback", async () => {
  let readbackCalls = 0;
  const transport = createGoogleDriveMetadataTransport(fakeClient({
    readback: async ({ expectedMetadataSha256 }) => {
      readbackCalls++;
      return {
        verified: expectedMetadataSha256 === "a".repeat(64),
        authorityId: "google-drive",
        metadataSha256: "a".repeat(64),
        file
      };
    }
  }));
  const valid = await transport.verifyEvidence({
    expectedAuthorityId: "google-drive",
    evidence: { authorityId: "google-drive", evidenceReference: "drive://file/drive-file-1",
      fileId: file.id, metadataSha256: "a".repeat(64) }
  });
  assert.equal(valid.verified, true);
  assert.equal(valid.sha256, "a".repeat(64));
  const invalid = await transport.verifyEvidence({
    expectedAuthorityId: "google-drive",
    evidence: { authorityId: "google-drive", evidenceReference: "drive://file/drive-file-1",
      fileId: file.id, metadataSha256: "b".repeat(64) }
  });
  assert.equal(invalid.verified, false);
  assert.equal(readbackCalls, 2);
});
test("rejects evidence with wrong authority or malformed envelope", async () => {
  const transport = createGoogleDriveMetadataTransport(fakeClient());
  const result = await transport.verifyEvidence({
    expectedAuthorityId: "untrusted",
    evidence: { authorityId: "google-drive", evidenceReference: "ref",
      fileId: file.id, metadataSha256: "a".repeat(64) }
  });
  assert.equal(result.verified, false);
});
test("creates evidence bound to the exact metadata snapshot and reference", () => {
  const transport = createGoogleDriveMetadataTransport(fakeClient());
  const evidence = transport.createEvidence(file, "drive://file/drive-file-1");
  assert.equal(evidence.fileId, file.id);
  assert.equal(evidence.authorityId, "google-drive");
  assert.equal(evidence.evidenceReference, "drive://file/drive-file-1");
  assert.match(evidence.metadataSha256, /^[a-f0-9]{64}$/);
});

test("rejects a readback that claims success but returns wrong authority, file identity, or digest", async () => {
  const cases = [
    { authorityId: "untrusted", file: { id: file.id }, metadataSha256: "a".repeat(64) },
    { authorityId: "google-drive", file: { id: "other-file" }, metadataSha256: "a".repeat(64) },
    { authorityId: "google-drive", file: { id: file.id }, metadataSha256: "b".repeat(64) }
  ];
  for (const spoofed of cases) {
    const transport = createGoogleDriveMetadataTransport(fakeClient({
      readback: async () => ({ verified: true, ...spoofed })
    }));
    const result = await transport.verifyEvidence({
      expectedAuthorityId: "google-drive",
      evidence: { authorityId: "google-drive", evidenceReference: "drive://file/drive-file-1",
        fileId: file.id, metadataSha256: "a".repeat(64) }
    });
    assert.equal(result.verified, false);
    assert.equal(result.reason, "GOOGLE_DRIVE_METADATA_READBACK_MISMATCH");
  }
});
