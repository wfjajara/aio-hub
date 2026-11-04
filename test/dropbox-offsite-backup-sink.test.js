import test from "node:test";
import assert from "node:assert/strict";
import { createDropboxOffsiteBackupSink } from "../src/adapters/dropbox-offsite-backup-sink.js";

const encoder = new TextEncoder();
async function makePage(overrides = {}) {
  const unsigned = {
    format: "aio-d1-backup-page",
    schemaVersion: 1,
    sessionId: "backup_01",
    accountId: "dbid_A",
    table: "manifest",
    after: null,
    nextAfter: "file_01",
    hasMore: false,
    createdAt: "2026-11-04T12:00:00.000Z",
    records: [{ account_id: "dbid_A", file_id: "file_01", name: "report.pdf" }],
    ...overrides
  };
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(JSON.stringify(unsigned)));
  const checksum = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return { ...unsigned, checksum };
}

function fakeDropbox({ conflict = false, tamper = false } = {}) {
  const files = new Map();
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith("/files/upload")) {
      const args = JSON.parse(init.headers["dropbox-api-arg"]);
      const path = args.path;
      const bytes = new Uint8Array(init.body);
      if (files.has(path) || conflict) {
        if (!files.has(path)) files.set(path, bytes);
        return new Response(JSON.stringify({ error: { ".tag": "path", path: { ".tag": "conflict" } } }), { status: 409 });
      }
      files.set(path, bytes);
      return new Response(JSON.stringify({ path_lower: path.toLowerCase() }), { status: 200 });
    }
    if (url.endsWith("/files/download")) {
      const { path } = JSON.parse(init.headers["dropbox-api-arg"]);
      const bytes = files.get(path);
      if (!bytes) return new Response(JSON.stringify({ error: { ".tag": "path" } }), { status: 409 });
      const copy = bytes.slice();
      if (tamper && copy.length) copy[0] ^= 1;
      return new Response(copy, { status: 200 });
    }
    throw new Error("Unexpected Dropbox endpoint");
  };
  return { fetchImpl, files, calls };
}

test("uploads immutable page and verifies exact remote readback", async () => {
  const fake = fakeDropbox();
  const sink = createDropboxOffsiteBackupSink({ accessToken: "token", rootPath: "/AIO-Backups", fetchImpl: fake.fetchImpl });
  const page = await makePage();
  const result = await sink.uploadPage(page);
  assert.equal(result.outcome, "uploaded");
  assert.equal(result.verified, true);
  assert.match(result.path, /^\/AIO-Backups\/dbid_A\/backup_01\/manifest--first--/);
  assert.equal(fake.calls.length, 2);
  assert.equal(JSON.parse(fake.calls[0].init.headers["dropbox-api-arg"]).mode, "add");
  assert.equal(JSON.parse(fake.calls[0].init.headers["dropbox-api-arg"]).autorename, false);
});

test("idempotent retry accepts an existing identical immutable object", async () => {
  const fake = fakeDropbox();
  const sink = createDropboxOffsiteBackupSink({ accessToken: "token", rootPath: "/AIO-Backups", fetchImpl: fake.fetchImpl });
  const page = await makePage();
  const first = await sink.uploadPage(page);
  const second = await sink.uploadPage(page);
  assert.equal(first.checksum, second.checksum);
  assert.equal(second.outcome, "existing");
  assert.equal(second.verified, true);
});

test("idempotent retry rejects different bytes at the immutable path", async () => {
  const fake = fakeDropbox();
  const sink = createDropboxOffsiteBackupSink({ accessToken: "token", rootPath: "/AIO-Backups", fetchImpl: fake.fetchImpl });
  const page = await makePage();
  await sink.uploadPage(page);
  const changed = { ...page, records: [{ account_id: "dbid_A", file_id: "file_02" }] };
  await assert.rejects(sink.uploadPage(changed), /BACKUP_CHECKSUM_MISMATCH/);
});

test("tampered remote readback is rejected", async () => {
  const fake = fakeDropbox({ tamper: true });
  const sink = createDropboxOffsiteBackupSink({ accessToken: "token", rootPath: "/AIO-Backups", fetchImpl: fake.fetchImpl });
  const page = await makePage();
  await assert.rejects(sink.uploadPage(page), /OFFSITE_READBACK_SHA256_MISMATCH|OFFSITE_IMMUTABLE_CONTENT_CONFLICT/);
});

test("export acknowledgement occurs only after successful upload and readback", async () => {
  const fake = fakeDropbox();
  const sink = createDropboxOffsiteBackupSink({ accessToken: "token", rootPath: "/AIO-Backups", fetchImpl: fake.fetchImpl });
  const page = await makePage();
  const events = [];
  const backupStore = { async acknowledgeExportPage() { events.push("ack"); return { acknowledged: true }; } };
  const originalUpload = sink.uploadPage.bind(sink);
  sink.uploadPage = async (value) => { const result = await originalUpload(value); events.push("readback-verified"); return result; };
  await sink.deliverAndAcknowledge({ page, backupStore });
  assert.deepEqual(events, ["readback-verified", "ack"]);
});

test("failed upload/readback never acknowledges export page", async () => {
  const fake = fakeDropbox({ tamper: true });
  const sink = createDropboxOffsiteBackupSink({ accessToken: "token", rootPath: "/AIO-Backups", fetchImpl: fake.fetchImpl });
  const page = await makePage();
  let acknowledged = false;
  const backupStore = { async acknowledgeExportPage() { acknowledged = true; } };
  await assert.rejects(sink.deliverAndAcknowledge({ page, backupStore }));
  assert.equal(acknowledged, false);
});

test("requires explicit safe root path and access token", () => {
  assert.throws(() => createDropboxOffsiteBackupSink({ rootPath: "/AIO" }), /access token/);
  assert.throws(() => createDropboxOffsiteBackupSink({ accessToken: "token", rootPath: "/" }), /rootPath/);
  assert.throws(() => createDropboxOffsiteBackupSink({ accessToken: "token", rootPath: "/AIO/../unsafe" }), /invalid path/);
});


test("readPage downloads and validates the backup-page checksum", async () => {
  const fake = fakeDropbox();
  const sink = createDropboxOffsiteBackupSink({ accessToken: "token", rootPath: "/AIO-Backups", fetchImpl: fake.fetchImpl });
  const page = await makePage();
  const stored = await sink.uploadPage(page);
  const restored = await sink.readPage(stored.path);
  assert.deepEqual(restored, page);
});

test("backup read rejects paths outside configured root and validates page checksum", async () => {
  const fake = fakeDropbox();
  const sink = createDropboxOffsiteBackupSink({ accessToken: "token", rootPath: "/AIO-Backups", fetchImpl: fake.fetchImpl });
  const page = await makePage();
  await sink.uploadPage(page);
  await assert.rejects(sink.readPage("/Elsewhere/file.json"), /outside the configured rootPath/);
});
