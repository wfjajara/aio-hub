import test from "node:test";
import assert from "node:assert/strict";
import {
  createGoogleDriveReadOnlyClient, createGoogleDriveEvidence,
  GOOGLE_DRIVE_METADATA_SCOPE, GOOGLE_DRIVE_FILE_FIELDS
} from "../../src/p0/google-drive-readonly-client.mjs";

const file = {
  id: "file-123", name: "Quarterly report.pdf", mimeType: "application/pdf",
  modifiedTime: "2026-10-30T10:00:00.000Z", size: "2048",
  webViewLink: "https://drive.google.com/file/d/file-123/view",
  parents: ["folder-b", "folder-a"]
};
function response(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}
function makeClient({ scopes = [GOOGLE_DRIVE_METADATA_SCOPE], status = 200, body = { files: [file] } } = {}) {
  const calls = [];
  const client = createGoogleDriveReadOnlyClient({
    tokenProvider: async (request) => ({ accessToken: "test-token", scopes }),
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return response(body, status);
    }
  });
  return { client, calls };
}

test("lists Drive files using GET and the narrow metadata-only scope", async () => {
  const { client, calls } = makeClient();
  const result = await client.listFiles({ query: "trashed = false", pageSize: 5000 });
  assert.equal(result.files[0].id, "file-123");
  const url = new URL(calls[0].url);
  assert.equal(url.pathname, "/drive/v3/files");
  assert.equal(url.searchParams.get("q"), "trashed = false");
  assert.equal(url.searchParams.get("pageSize"), "1000");
  assert.equal(url.searchParams.get("fields"), GOOGLE_DRIVE_FILE_FIELDS);
  assert.equal(calls[0].options.method, "GET");
  assert.equal(calls[0].options.headers.Authorization, "Bearer test-token");
});
test("gets one file's metadata using encoded ID and no content download", async () => {
  const { client, calls } = makeClient({ body: file });
  const result = await client.getFileMetadata({ fileId: "id/with space" });
  assert.equal(result.id, file.id);
  assert.match(calls[0].url, /id%2Fwith%20space/);
  assert.equal(new URL(calls[0].url).searchParams.get("alt"), null);
});
test("blocks token without metadata-only OAuth scope", async () => {
  const { client, calls } = makeClient({ scopes: ["https://www.googleapis.com/auth/drive"] });
  await assert.rejects(client.listFiles(), /GOOGLE_DRIVE_METADATA_SCOPE_NOT_GRANTED/);
  assert.equal(calls.length, 0);
});
test("blocks missing token and malformed query/page token", async () => {
  const noToken = createGoogleDriveReadOnlyClient({
    tokenProvider: async () => ({ scopes: [GOOGLE_DRIVE_METADATA_SCOPE] }),
    fetchImpl: async () => response({})
  });
  await assert.rejects(noToken.listFiles(), /ACCESS_TOKEN_UNAVAILABLE/);
  const { client } = makeClient();
  await assert.rejects(client.listFiles({ query: " " }), /QUERY_INVALID/);
  await assert.rejects(client.listFiles({ pageToken: " " }), /PAGE_TOKEN_INVALID/);
});
test("clamps page size and supports pagination token", async () => {
  const { client, calls } = makeClient({ body: { files: [], nextPageToken: "next-page" } });
  await client.listFiles({ pageSize: 0, pageToken: "next-page" });
  const params = new URL(calls[0].url).searchParams;
  assert.equal(params.get("pageSize"), "100");
  assert.equal(params.get("pageToken"), "next-page");
});
test("readback verifies metadata against a stable SHA-256 fingerprint", async () => {
  const { client } = makeClient({ body: file });
  const evidence = createGoogleDriveEvidence(file);
  const result = await client.readback({
    fileId: file.id, expectedMetadataSha256: evidence.metadataSha256
  });
  assert.equal(result.verified, true);
  assert.equal(result.authorityId, "google-drive");
  assert.equal(result.metadataSha256, evidence.metadataSha256);
  assert.deepEqual(evidence.metadata.parents, ["folder-a", "folder-b"]);
});
test("readback detects metadata drift and API failures", async () => {
  const { client } = makeClient({ body: { ...file, name: "Changed.pdf" } });
  const result = await client.readback({ fileId: file.id, expectedMetadataSha256: "0".repeat(64) });
  assert.equal(result.verified, false);
  const failing = makeClient({ status: 403 }).client;
  await assert.rejects(failing.listFiles(), /GOOGLE_DRIVE_API_HTTP_403/);
});
test("read-only client cannot mutate Drive", async () => {
  const { client } = makeClient();
  await assert.rejects(client.mutate(), /MUTATIONS_BLOCKED/);
});
