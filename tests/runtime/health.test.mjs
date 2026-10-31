import test from "node:test";
import assert from "node:assert/strict";
import healthHandler, { healthPayload } from "../../api/health.mjs";

function mockResponse() {
  return {
    headers: {}, statusCode: null, body: null,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; }
  };
}

test("health payload identifies service and healthy status", () => {
  const payload = healthPayload();
  assert.equal(payload.status, "ok");
  assert.equal(payload.service, "aio-hub");
  assert.equal(payload.version, "0.1.0");
  assert.equal(typeof payload.timestamp, "string");
});

test("health endpoint returns no-store JSON response", () => {
  const response = mockResponse();
  healthHandler({}, response);
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["Cache-Control"], "no-store");
  assert.equal(response.headers["X-Content-Type-Options"], "nosniff");
  assert.equal(response.body.status, "ok");
});
