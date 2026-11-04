import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import worker, { createDropboxCloudflareHandler } from "../src/dropbox/cloudflare-worker.js";

const secret = "cloudflare-test-only-secret";
const sign = (body) => createHmac("sha256", secret).update(body).digest("hex");
const makeRequest = (method, url, body = "", signature = "", headers = {}) => new Request(url, {
  method,
  headers: { ...(signature ? { "x-dropbox-signature": signature } : {}), ...headers },
  body: method === "GET" ? undefined : body
});
const configuredEnv = (send = async () => {}) => ({
  DROPBOX_APP_SECRET: secret,
  DROPBOX_NOTIFICATIONS_QUEUE: { send }
});

test("GET challenge is echoed without requiring bindings", async () => {
  const response = await worker.fetch(makeRequest("GET", "https://example.test/webhook?challenge=challenge-123"), {});
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "challenge-123");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});

test("GET without challenge returns 400", async () => {
  const response = await worker.fetch(makeRequest("GET", "https://example.test/webhook"), {});
  assert.equal(response.status, 400);
});

test("unsupported method returns 405", async () => {
  const response = await worker.fetch(new Request("https://example.test/webhook", { method: "PUT" }), {});
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET, POST");
});

test("POST fails closed when secret or Queue binding is absent", async () => {
  const body = JSON.stringify({ list_folder: { accounts: ["dbid:A"] } });
  const response = await worker.fetch(makeRequest("POST", "https://example.test/webhook", body, sign(body)), {});
  assert.equal(response.status, 503);
});

test("POST verifies HMAC and enqueues deduplicated account IDs", async () => {
  const body = JSON.stringify({ list_folder: { accounts: ["dbid:A", "dbid:A", "dbid:B"] } });
  let queued;
  const response = await worker.fetch(
    makeRequest("POST", "https://example.test/webhook", body, sign(body)),
    configuredEnv(async (message) => { queued = message; })
  );
  assert.equal(response.status, 200);
  assert.deepEqual(queued.accountIds, ["dbid:A", "dbid:B"]);
  assert.equal(queued.provider, "dropbox");
  assert.ok(Number.isFinite(Date.parse(queued.receivedAt)));
});

test("POST rejects invalid HMAC", async () => {
  const body = JSON.stringify({ list_folder: { accounts: ["dbid:A"] } });
  const response = await worker.fetch(
    makeRequest("POST", "https://example.test/webhook", body, "0".repeat(64)),
    configuredEnv()
  );
  assert.equal(response.status, 403);
});

test("POST rejects malformed JSON after authenticating raw bytes", async () => {
  const body = "{not-json";
  const response = await worker.fetch(
    makeRequest("POST", "https://example.test/webhook", body, sign(body)),
    configuredEnv()
  );
  assert.equal(response.status, 400);
});

test("POST rejects malformed notification account IDs", async () => {
  const body = JSON.stringify({ list_folder: { accounts: ["dbid:A", 42] } });
  const response = await worker.fetch(
    makeRequest("POST", "https://example.test/webhook", body, sign(body)),
    configuredEnv()
  );
  assert.equal(response.status, 400);
});

test("POST returns 503 when Queue send fails", async () => {
  const body = JSON.stringify({ list_folder: { accounts: ["dbid:A"] } });
  const response = await worker.fetch(
    makeRequest("POST", "https://example.test/webhook", body, sign(body)),
    configuredEnv(async () => { throw new Error("queue unavailable"); })
  );
  assert.equal(response.status, 503);
});

test("POST rejects oversized payload", async () => {
  const body = "x".repeat(64 * 1024 + 1);
  const response = await worker.fetch(
    makeRequest("POST", "https://example.test/webhook", body, sign(body)),
    configuredEnv()
  );
  assert.equal(response.status, 413);
});

test("factory handler is independently callable", async () => {
  const handler = createDropboxCloudflareHandler();
  const response = await handler(makeRequest("GET", "https://example.test/webhook?challenge=factory"), {});
  assert.equal(await response.text(), "factory");
});
