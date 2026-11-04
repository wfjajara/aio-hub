import test from "node:test";
import assert from "node:assert/strict";
import { createDropboxEntryIdempotencyKey } from "../src/dropbox/idempotency.js";

test("same entry and cursor produce stable idempotency key", () => {
  const input = { accountId: "dbid:A", cursor: "c1", fileId: "id:file", rev: "rev1", tag: "file" };
  assert.equal(createDropboxEntryIdempotencyKey(input), createDropboxEntryIdempotencyKey(input));
});

test("changed revision or cursor changes idempotency key", () => {
  const input = { accountId: "dbid:A", cursor: "c1", fileId: "id:file", rev: "rev1", tag: "file" };
  assert.notEqual(createDropboxEntryIdempotencyKey(input), createDropboxEntryIdempotencyKey({ ...input, rev: "rev2" }));
  assert.notEqual(createDropboxEntryIdempotencyKey(input), createDropboxEntryIdempotencyKey({ ...input, cursor: "c2" }));
});

test("required identity fields are validated", () => {
  assert.throws(() => createDropboxEntryIdempotencyKey({ accountId: "", cursor: "c1", fileId: "id:file", tag: "file" }), /accountId/);
});
