import test from "node:test";
import assert from "node:assert/strict";
import { processDropboxAccountChanges } from "../src/dropbox/cursor-worker.js";

test("cursor reset stages every snapshot page and finalizes only after last page", async () => {
  const staged = [], events = [];
  let initialResetCheck = true;
  const result = await processDropboxAccountChanges({
    accountId: "dbid:reset",
    cursorStore: { get: async () => "expired" },
    dropboxClient: {
      listFolderContinue: async ({ cursor }) => {
        if (initialResetCheck) { initialResetCheck = false; throw { code: "RESET" }; }
        assert.equal(cursor, "snapshot-1");
        return { entries: [{ id: "f2" }], cursor: "snapshot-2", has_more: false };
      },
      listFolder: async () => ({ entries: [{ id: "f1" }], cursor: "snapshot-1", has_more: true })
    },
    manifestStore: {
      beginSnapshot: async () => { events.push("begin"); return { snapshotId: "snap-1" }; },
      persistSnapshotPageAndAdvanceCursor: async (page) => {
        staged.push(page); events.push(page.hasMore ? "page" : "final");
      }
    },
    lease: { withAccountLock: (_id, fn) => fn() }
  });
  assert.equal(result.recoveredFromReset, true);
  assert.equal(result.pages, 2);
  assert.equal(result.entriesSeen, 2);
  assert.deepEqual(events, ["begin", "page", "final"]);
  assert.equal(staged[0].hasMore, true);
  assert.equal(staged[1].hasMore, false);
  assert.equal(result.cursor, "snapshot-2");
});
