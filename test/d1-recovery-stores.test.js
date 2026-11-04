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
    first:(sql)=>sql.includes("sync_recovery_sessions")?{accountId:"dbid:A",mode:"BACKUP",state:"RUNNING"}:
      sql.includes("SELECT is_complete FROM sync_recovery_table_progress")?{is_complete:1,last_key:null}:null,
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
  const ack=await backupStore.acknowledgeExportPage({sessionId:"backup-1",page});
  assert.deepEqual(ack,{acknowledged:true,table:"manifest",complete:false});
  assert.ok(db.runs.some((x)=>x.sql.includes("sync_recovery_table_progress")));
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
  await assert.rejects(restoreStore.restorePage({sessionId:"restore-1",page}),/RECOVERY_TABLE_ORDER_VIOLATION/);
  assert.equal(db.batches.length,0);
});

test("backup completion requires all recovery tables", async () => {
  const db=fakeD1();
  const {backupStore}=createD1RecoveryStores({db});
  await assert.rejects(backupStore.complete({sessionId:"s1"}),/BACKUP_INCOMPLETE/);
});

test("restore records accounts-first progress atomically and rejects untrusted columns", async () => {
  let accountExists=false;
  const batches=[];
  const db={
    prepare(sql) {
      return {
        sql,values:[],
        bind(...values){this.values=values;return this;},
        async first(){
          if(this.sql.includes("sync_recovery_sessions")) return {accountId:"dbid:R",mode:"RESTORE",state:"RUNNING"};
          if(this.sql.includes("SELECT is_complete FROM sync_recovery_table_progress")) return {is_complete:1};
          if(this.sql.includes("SELECT last_key AS lastKey")) return null;
          if(this.sql.includes("sync_accounts")) return accountExists?{account_id:"dbid:R"}:null;
          return null;
        },
        async run(){return {success:true,meta:{changes:1}};}
      };
    },
    async batch(statements){
      batches.push(statements);
      if(statements.some((x)=>x.sql.includes("INSERT OR REPLACE INTO sync_accounts"))) accountExists=true;
      return statements.map(()=>({success:true,meta:{changes:1}}));
    }
  };
  const {restoreStore}=createD1RecoveryStores({db});
  const accountUnsigned={format:"aio-d1-backup-page",schemaVersion:1,sessionId:"restore-1",accountId:"dbid:R",table:"accounts",after:null,nextAfter:null,hasMore:false,createdAt:"2026-11-04T12:00:00.000Z",records:[{account_id:"dbid:R",cursor:"c1",cursor_version:1,snapshot_generation:0,sync_state:"SYNCING",updated_at:"2026-11-04T12:00:00.000Z"}]};
  const accountPage={...accountUnsigned,checksum:await checksum(accountUnsigned)};
  const restoredAccount=await restoreStore.restorePage({sessionId:"restore-1",page:accountPage});
  assert.equal(restoredAccount.complete,true);
  const snapshotsUnsigned={format:"aio-d1-backup-page",schemaVersion:1,sessionId:"restore-1",accountId:"dbid:R",table:"snapshots",after:null,nextAfter:null,hasMore:false,createdAt:"2026-11-04T12:00:00.000Z",records:[]};
  const snapshotsPage={...snapshotsUnsigned,checksum:await checksum(snapshotsUnsigned)};
  const restoredSnapshots=await restoreStore.restorePage({sessionId:"restore-1",page:snapshotsPage});
  assert.equal(restoredSnapshots.complete,true);
  const manifestUnsigned={format:"aio-d1-backup-page",schemaVersion:1,sessionId:"restore-1",accountId:"dbid:R",table:"manifest",after:null,nextAfter:"f1",hasMore:false,createdAt:"2026-11-04T12:00:00.000Z",records:[{account_id:"dbid:R",file_id:"f1",metadata_json:"{}",malicious_column:"DROP TABLE sync_accounts"}]};
  const manifestPage={...manifestUnsigned,checksum:await checksum(manifestUnsigned)};
  const restoredManifest=await restoreStore.restorePage({sessionId:"restore-1",page:manifestPage});
  assert.equal(restoredManifest.restoredRecords,1);
  const manifestSql=batches.at(-1).map((x)=>x.sql).join("\\n");
  assert.ok(manifestSql.includes("INSERT OR REPLACE INTO file_manifest"));
  assert.ok(!manifestSql.includes("malicious_column"));
  assert.ok(manifestSql.includes("sync_recovery_table_progress"));
});
