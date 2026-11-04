import test from "node:test";
import assert from "node:assert/strict";
import { createD1DropboxStores } from "../src/adapters/d1-dropbox-stores.js";

function fakeD1() {
  const batches = [], runs = [];
  const db = {
    batches, runs,
    prepare(sql) {
      return {
        sql, values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (this.sql.includes("SELECT cursor FROM sync_accounts")) return { cursor: "cursor-old" };
          if (this.sql.includes("SELECT snapshot_generation")) return { snapshot_generation: 3 };
          if (this.sql.includes("SELECT s.snapshot_id AS snapshotId")) return { snapshotId: "snap-active", cursor: "checkpoint" };
          if (this.sql.includes("SELECT lease_token")) return { lease_token: "lease-token" };
          if (this.sql.includes("SELECT generation,state FROM sync_snapshots")) return { generation: 4, state: "BUILDING" };
          return null;
        },
        async run() { runs.push(this.sql); return { success: true, meta: { changes: 1 } }; }
      };
    },
    async batch(statements) { batches.push(statements); return statements.map(() => ({ success: true, meta: { changes: 1 } })); }
  };
  return db;
}

test("D1 factory requires a real binding contract", () => {
  assert.throws(() => createD1DropboxStores({ db: {} }), /Cloudflare D1 binding/);
});

test("page persistence batches manifest, idempotency, cursor and audit atomically", async () => {
  const db = fakeD1();
  const { manifestStore } = createD1DropboxStores({ db, clock: () => "2026-11-04T12:00:00.000Z" });
  const result = await manifestStore.persistPageAndAdvanceCursor({
    accountId: "dbid:test", cursor: "cursor-new",
    entries: [{ ".tag": "file", id: "id:1", rev: "r1", path_lower: "/a", name: "a" }]
  });
  assert.equal(result.persistedEntries, 1);
  assert.equal(db.batches.length, 1);
  const sql = db.batches[0].map((item) => item.sql);
  assert.ok(sql.some((value) => value.includes("INSERT INTO file_manifest")));
  assert.ok(sql.some((value) => value.includes("INSERT OR IGNORE INTO sync_idempotency")));
  assert.ok(sql.some((value) => value.includes("INSERT INTO sync_accounts")));
  assert.ok(sql.some((value) => value.includes("INSERT INTO sync_audit")));
});

test("invalid manifest entry aborts before any D1 batch", async () => {
  const db = fakeD1();
  const { manifestStore } = createD1DropboxStores({ db });
  await assert.rejects(manifestStore.persistPageAndAdvanceCursor({
    accountId: "dbid:test", cursor: "c1", entries: [{ name: "missing-id" }]
  }), /entry.id/);
  assert.equal(db.batches.length, 0);
});

test("snapshot final page tombstones stale rows only in final atomic batch", async () => {
  const db = fakeD1();
  const { manifestStore } = createD1DropboxStores({ db, clock: () => "2026-11-04T12:00:00.000Z" });
  await manifestStore.persistSnapshotPageAndAdvanceCursor({
    accountId: "dbid:test", snapshotId: "snap-1", cursor: "c2",
    entries: [{ ".tag": "file", id: "id:current", rev: "r2" }], hasMore: false
  });
  const sql = db.batches[0].map((item) => item.sql);
  assert.ok(sql.some((value) => value.includes("seen_generation")));
  assert.ok(sql.some((value) => value.includes("UPDATE sync_snapshots SET last_cursor")));
  assert.ok(sql.some((value) => value.includes("SET is_deleted=1")));
  assert.ok(sql.some((value) => value.includes("state='COMPLETE'")));
});

test("active snapshot lookup exposes the last durable cursor checkpoint", async () => {
  const db = fakeD1();
  const { manifestStore } = createD1DropboxStores({ db });
  assert.deepEqual(await manifestStore.getActiveSnapshot("dbid:test"), {
    snapshotId: "snap-active", cursor: "checkpoint"
  });
});

test("D1 account lease can be renewed and is token-scoped", async () => {
  const db = fakeD1();
  const { lease } = createD1DropboxStores({
    db, tokenFactory: () => "lease-token",
    clock: () => "2026-11-04T12:00:00.000Z"
  });
  const renewed = await lease.withAccountLock("dbid:test", async ({ renew }) => renew());
  assert.equal(renewed, "2026-11-04T12:05:00.000Z");
  assert.ok(db.runs.some((sql) => sql.includes("UPDATE sync_account_leases SET lease_expires_at")));
  assert.ok(db.runs.some((sql) => sql.includes("DELETE FROM sync_account_leases WHERE account_id=? AND lease_token=?")));
});
