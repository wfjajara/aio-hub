import test from "node:test";
import assert from "node:assert/strict";
import { createDropboxApiClient } from "../src/dropbox/api-client.js";

test("list_folder sends recursive tombstone-aware read request", async () => {
  let call;
  const client = createDropboxApiClient({
    getAccessToken: async () => "test-token",
    fetchImpl: async (url, init) => {
      call = { url, init };
      return new Response(JSON.stringify({ entries: [], cursor: "c1", has_more: false }), { status: 200 });
    }
  });
  const result = await client.listFolder();
  assert.equal(call.url, "https://api.dropboxapi.com/2/files/list_folder");
  assert.equal(call.init.headers.authorization, "Bearer test-token");
  assert.deepEqual(JSON.parse(call.init.body), {
    path: "", recursive: true, include_deleted: true,
    include_mounted_folders: true, include_non_downloadable_files: true
  });
  assert.equal(result.cursor, "c1");
});

test("list_folder/continue requires a cursor", async () => {
  const client = createDropboxApiClient({ getAccessToken: async () => "test-token", fetchImpl: async () => new Response("{}") });
  await assert.rejects(client.listFolderContinue({ cursor: "" }), /cursor is required/);
});

test("expired or revoked auth is classified fail-closed", async () => {
  const client = createDropboxApiClient({
    getAccessToken: async () => "test-token",
    fetchImpl: async () => new Response(JSON.stringify({ error_summary: "expired_access_token/" }), { status: 401 })
  });
  await assert.rejects(client.listFolder(), (error) => error.code === "AUTH_REVOKED_OR_EXPIRED" && error.status === 401);
});
