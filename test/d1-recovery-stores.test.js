import test from "node:test";
import assert from "node:assert/strict";
import { createD1RecoveryStores, replayPendingDropboxNotifications, reconcileRegisteredDropboxAccounts } from "../src/adapters/d1-recovery-stores.js";

function fakeD1({ first = null, all = [] } = {}) {
  const allCalls = [], runs = [];
  return {
    batches: [], runs, allCalls,
    prepare(sql) {
      return {
        sql, values: [],
        bind(...values) { this.values = values; return this; },
        async first() { return typeof first === "function" ? first(this.sql,this.values) : first; },
        async all() { allCalls.push({sql:this.sql,values:this.values}); return { results: typeof all === "function" ? all(this.sql,this.values) : all }; },
        async run() { runs.push({sql:this.sql,values:this.values}); return { success:true,meta:{changes:1} }; }
      };
    },
    async batch(statements) { this.batches.push(statements); return statements.map(() => ({success:true,meta:{changes:1}})); }
  };
}

async function checksum(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2,"0")).join("");
}

test("notification inbox records unique accounts durably before Queue wake-up", async () => {
  const db = fakeD1();
  const { inboxStore } = createD1RecoveryStores({ db });
  const result = await inboxStore.recordNotifications({
    accountIds:["dbid:A","dbid:A","dbid:B"], notificationHash:"a".repeat(64),
    receivedAt:"2026-11-04T12:00:00.000Z"
  });
  assert.equal(result.recordedAccounts,2);
  assert.equal(db.batches.length,1);
  assert.equal(db.batches[0].length,4);
  assert.ok(db.batches[0].filter((x) => x.sql.includes("dropbox_notification_inbox")).length===2);
});

test("pending inbox records are replayed and marked processed", async () => {
  const db = fakeD1({ all:[{accountId:"dbid:A",notificationHash:"h1",attempts:0}] });
  const { inboxStore } = createD1RecoveryStores({ db });
  const seen=[];
  const result=await replayPendingDropboxNotifications({inboxStore,processAccount:async(id)=>seen.push(id)});
  assert.deepEqual(result,{scanned:1,processed:1,failed:0});
  assert.deepEqual(seen,["dbid:A"]);
  assert.ok(db.runs.some((x)=>x.sql.includes("SET processed_at=?")));
});

test("failed replay is retained for retry with bounded error detail", async () => {
  const db = fakeD1({ all:[{accountId:"dbid:A",notificationHash:"h1",attempts:0}] });
  const { inboxStore } = createD1RecoveryStores({ db });
  const result=await replayPendingDropboxNotifications({inboxStore,processAccount:async()=>{throw new Error("Dropbox temporarily unavailable")}});
  assert.deepEqual(result,{scanned:1,processed:0,failed:1});
  assert.ok(db.runs.some((x)=>x.sql.includes("attempts=attempts+1")));
  assert.equal(db.runs.at(-1).values[0],"Dropbox temporarily unavailable");
});

test("reconciliation sweep enumerates durable registered accounts", async () => {
  const db=fakeD1({all:[{accountId:"dbid:A"},{accountId:"dbid:B"}]});
  const {inboxStore}=createD1RecoveryStores({db});
  const seen=[];
  const result=await reconcileRegisteredDropboxAccounts({inboxStore,processAccount:async(id)=>seen.push(id),pageSize:10});
  assert.deepEqual(result,{scanned:2,processed:2,failed:0});
  assert.deepEqual(seen,["dbid:A","dbid:B"]);
});

test("backup export page is versioned, account-scoped, paginated and checksummed", async () => {
  const db=fakeD1({
    first:{accountId:"dbid:A",mode:"BACKUP",state:"RUNNING"},
    all:[{file_id:"f1",account_id:"dbid:A"},{file_id:"f2",account_id:"dbid:A"}]
  });
  const {backupStore}=createD1RecoveryStores({db});
  const page=await backupStore.exportPage({sessionId:"backup-1",table:"manifest",limit:1});
  assert.equal(page.format,"aio-d1-backup-page");
  assert.equal(page.schemaVersion,1);
  assert.equal(page.records.length,1);
  assert.equal(page.nextAfter,"f1");
  assert.equal(page.hasMore,true);
  const {checksum:actual,...unsigned}=page;
  assert.equal(actual,await checksum(unsigned));
});

test("restore rejects tampered backup pages before writing", async () => {
  const db=fakeD1({first:{accountId:"dbid:A",mode:"RESTORE",state:"RUNNING"}});
  const {restoreStore}=createD1RecoveryStores({db});
  const page={format:"aio-d1-backup-page",schemaVersion:1,sessionId:"restore-1",accountId:"dbid:A",table:"accounts",after:null,nextAfter:null,hasMore:false,createdAt:"2026-11-04T12:00:00.000Z",records:[{account_id:"dbid:A"}],checksum:"0".repeat(64)};
  await assert.rejects(restoreStore.restorePage({sessionId:"restore-1",page}),/BACKUP_CHECKSUM_MISMATCH/);
  assert.equal(db.batches.length,0);
});

test("restore enforces accounts-first order and writes only allowlisted columns", async () => {
  const db=fakeD1({
    first:(sql)=>sql.includes("sync_recovery_sessions")?{accountId:"dbid:A",mode:"RESTORE",state:"RUNNING"}:null
  });
  const {restoreStore}=createD1RecoveryStores({db});
  const unsigned={format:"aio-d1-backup-page",schemaVersion:1,sessionId:"restore-1",accountId:"dbid:A",table:"manifest",after:null,nextAfter:"f1",hasMore:false,createdAt:"2026-11-04T12:00:00.000Z",records:[{account_id:"dbid:A",file_id:"f1",metadata_json:"{}",malicious_column:"DROP TABLE sync_accounts"}]};
  const page={...unsigned,checksum:await checksum(unsigned)};
  await assert.rejects(restoreStore.restorePage({sessionId:"restore-1",page}),/RESTORE_ACCOUNT_ROW_REQUIRED_FIRST/);
  assert.equal(db.batches.length,0);
});

test("backup completion requires all recovery tables", async () => {
  const db=fakeD1();
  const {backupStore}=createD1RecoveryStores({db});
  await assert.rejects(backupStore.complete({sessionId:"s1",tablesExported:["accounts"]}),/BACKUP_INCOMPLETE/);
});
