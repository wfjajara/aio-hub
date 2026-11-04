import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { adaptVercelNodeRequest } from "../src/dropbox/vercel-adapter.js";

test("adapts Node request with original raw body and forwarded host", async () => {
  const raw = Buffer.from('{"list_folder":{"accounts":["dbid:test"]}}');
  const req = Readable.from([raw]);
  req.method = "POST";
  req.url = "/api/dropbox/webhook";
  req.headers = { host: "aio.example.test", "x-forwarded-proto": "https", "x-dropbox-signature": "abc" };
  const adapted = await adaptVercelNodeRequest(req);
  assert.equal(adapted.url, "https://aio.example.test/api/dropbox/webhook");
  assert.equal(adapted.headers.get("x-dropbox-signature"), "abc");
  assert.deepEqual(Buffer.from(await adapted.arrayBuffer()), raw);
});

test("adapts GET challenge without a request body", async () => {
  const req = Readable.from([]);
  req.method = "GET";
  req.url = "/api/dropbox/webhook?challenge=nonce";
  req.headers = { host: "aio.example.test" };
  const adapted = await adaptVercelNodeRequest(req);
  assert.equal(adapted.method, "GET");
  assert.equal(new URL(adapted.url).searchParams.get("challenge"), "nonce");
  assert.equal(adapted.body, null);
});
