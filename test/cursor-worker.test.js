import test from "node:test";
import assert from "node:assert/strict";
import { processDropboxAccountChanges } from "../src/dropbox/cursor-worker.js";

const noOpLease = { withAccountLock: (_id, fn) => fn() };

test("bootstraps recursively and drains all pages", async () => {
  const saved = [], cursors = [];
  const result = await processDropboxAccountChanges({
    accountId: "dbid:test", cursorStore: { get: async () => null },
    dropboxClient: {
      listFolder: async () => ({ entries: [{ id: "1" }], cursor: "c1", has_more: true }),
      listFolderContinue: async ({ cursor }) => { cursors.push(cursor); return { entries: [{ id: "2" }], cursor: "c2", has_more: false }; }
    },
    manifestStore: { persistPageAndAdvanceCursor: async (page) => saved.push(page), reconcileSnapshotAndAdvanceCursor: async () => {} },
    lease: noOpLease
  });
  assert.equal(result.bootstrapped, true); assert.equal(result.pages, 2); assert.equal(result.entriesSeen, 2);
  assert.deepEqual(cursors, ["c1"]); assert.equal(saved.at(-1).cursor, "c2");
});

test("processes existing cursor until has_more is false", async () => {
  const saved = []; let call = 0;
  const result = await processDropboxAccountChanges({
    accountId: "dbid:test", cursorStore: { get: async () => "c0" },
    dropboxClient: { listFolderContinue: async () => { call++; return call === 1
      ? { entries: [{ id: "1" }], cursor: "c1", has_more: true }
      : { entries: [{ id: "2" }], cursor: "c2", has_more: false }; } },
    manifestStore: { persistPageAndAdvanceCursor: async (page) => saved.push(page), reconcileSnapshotAndAdvanceCursor: async () => {} },
    lease: noOpLease
  });
  assert.equal(result.pages, 2); assert.equal(result.entriesSeen, 2); assert.equal(result.cursor, "c2"); assert.equal(saved.length, 2);
});

test("cursor reset triggers snapshot reconciliation, not deletion", async () => {
  let reconciled = 0;
  const result = await processDropboxAccountChanges({
    accountId: "dbid:test", cursorStore: { get: async () => "expired" },
    dropboxClient: { listFolderContinue: async () => { throw { code: "RESET" }; },
      listFolder: async () => ({ entries: [{ id: "snapshot" }], cursor: "fresh", has_more: false }) },
    manifestStore: { persistPageAndAdvanceCursor: async () => {}, reconcileSnapshotAndAdvanceCursor: async ({ reason }) => { assert.equal(reason, "CURSOR_RESET"); reconciled++; } },
    lease: noOpLease
  });
  assert.equal(reconciled, 1); assert.equal(result.recoveredFromReset, true); assert.equal(result.cursor, "fresh");
});

test("requires all cursor-worker dependencies", async () => {
  await assert.rejects(processDropboxAccountChanges({ accountId: "dbid:test" }), /Missing required cursor-worker dependency/);
});
