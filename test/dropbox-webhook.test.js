import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createDropboxWebhookHandler } from "../src/dropbox/webhook.js";

const secret = "test-only-secret";
const sign = (body) => createHmac("sha256", secret).update(body).digest("hex");
const request = (method, url, body = "", signature = "") => new Request(url, {
  method,
  headers: signature ? { "x-dropbox-signature": signature } : {},
  body: method === "GET" ? undefined : body
});

test("GET challenge echoes challenge with safe headers", async () => {
  const handler = createDropboxWebhookHandler({ appSecret: secret, enqueueNotification: async () => {} });
  const response = await handler(request("GET", "https://example.test/api/dropbox/webhook?challenge=abc123"));
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "abc123");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("GET without challenge is rejected", async () => {
  const handler = createDropboxWebhookHandler({ appSecret: secret, enqueueNotification: async () => {} });
  const response = await handler(request("GET", "https://example.test/api/dropbox/webhook"));
  assert.equal(response.status, 400);
});

test("POST accepts valid signature and deduplicates account IDs", async () => {
  const body = JSON.stringify({ list_folder: { accounts: ["dbid:A", "dbid:A", "dbid:B"] } });
  let queued;
  const handler = createDropboxWebhookHandler({ appSecret: secret, enqueueNotification: async (item) => { queued = item; } });
  const response = await handler(request("POST", "https://example.test/api/dropbox/webhook", body, sign(body)));
  assert.equal(response.status, 200);
  assert.deepEqual(queued.accountIds, ["dbid:A", "dbid:B"]);
  assert.equal(queued.provider, "dropbox");
});

test("POST rejects invalid signature", async () => {
  const body = JSON.stringify({ list_folder: { accounts: ["dbid:A"] } });
  const handler = createDropboxWebhookHandler({ appSecret: secret, enqueueNotification: async () => {} });
  const response = await handler(request("POST", "https://example.test/api/dropbox/webhook", body, "0".repeat(64)));
  assert.equal(response.status, 403);
});

test("POST rejects malformed payload", async () => {
  const body = JSON.stringify({ list_folder: { accounts: [123] } });
  const handler = createDropboxWebhookHandler({ appSecret: secret, enqueueNotification: async () => {} });
  const response = await handler(request("POST", "https://example.test/api/dropbox/webhook", body, sign(body)));
  assert.equal(response.status, 400);
});

test("POST returns 503 when durable enqueue fails", async () => {
  const body = JSON.stringify({ list_folder: { accounts: ["dbid:A"] } });
  const handler = createDropboxWebhookHandler({ appSecret: secret, enqueueNotification: async () => { throw new Error("queue down"); } });
  const response = await handler(request("POST", "https://example.test/api/dropbox/webhook", body, sign(body)));
  assert.equal(response.status, 503);
});

test("receiver fails closed when not configured", async () => {
  const body = JSON.stringify({ list_folder: { accounts: ["dbid:A"] } });
  const handler = createDropboxWebhookHandler({ appSecret: "", enqueueNotification: async () => {} });
  const response = await handler(request("POST", "https://example.test/api/dropbox/webhook", body, sign(body)));
  assert.equal(response.status, 503);
});
