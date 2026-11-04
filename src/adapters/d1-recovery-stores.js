const encoder = new TextEncoder();
const SCHEMA_VERSION = 1;
const TABLES = {
  accounts: { table: "sync_accounts", key: null, columns: ["account_id","cursor","cursor_version","snapshot_id","snapshot_generation","sync_state","updated_at"] },
  manifest: { table: "file_manifest", key: "file_id", columns: ["account_id","file_id","rev","path_lower","name","entry_tag","is_deleted","server_modified","content_hash","metadata_json","seen_generation","first_seen_at","last_seen_at"] },
  idempotency: { table: "sync_idempotency", key: "idempotency_key", columns: ["idempotency_key","account_id","cursor_fingerprint","file_id","rev","entry_tag","processed_at"] },
  snapshots: { table: "sync_snapshots", key: "snapshot_id", columns: ["snapshot_id","account_id","generation","last_cursor","state","started_at","completed_at"] },
  audit: { table: "sync_audit", key: "audit_id", columns: ["audit_id","account_id","event_type","cursor_before","cursor_after","item_count","details_json","created_at"] },
  inbox: { table: "dropbox_notification_inbox", key: "notification_hash", columns: ["account_id","notification_hash","received_at","processed_at","attempts","last_error"] }
};
const EXPORT_ORDER = ["accounts","snapshots","manifest","idempotency","audit","inbox"];
async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function stmt(db, sql, values = []) { return db.prepare(sql).bind(...values); }
function rows(result) { return result?.results ?? []; }
function validateId(value, label) {
  if (typeof value !== "string" || !value.length) throw new TypeError(label + " must be a non-empty string");
}
function stableJson(value) { return JSON.stringify(value); }
async function assertPriorTablesComplete(db, sessionId, table) {
  const index = EXPORT_ORDER.indexOf(table);
  for (const prior of EXPORT_ORDER.slice(0,index)) {
    const progress = await stmt(db,"SELECT is_complete FROM sync_recovery_table_progress WHERE session_id=? AND table_name=?",[sessionId,prior]).first();
    if (progress?.is_complete !== 1) throw new Error("RECOVERY_TABLE_ORDER_VIOLATION");
  }
}
async function getProgress(db, sessionId, table) {
  return await stmt(db,"SELECT last_key AS lastKey,page_count AS pageCount,is_complete AS isComplete FROM sync_recovery_table_progress WHERE session_id=? AND table_name=?",[sessionId,table]).first();
}
function verifyPageEnvelope(page, sessionId) {
  if (!page || page.format !== "aio-d1-backup-page" || page.schemaVersion !== SCHEMA_VERSION || page.sessionId !== sessionId) throw new Error("BACKUP_FORMAT_UNSUPPORTED");
}
async function verifyChecksum(page) {
  const { checksum, ...unsigned } = page;
  if (await digest(stableJson(unsigned)) !== checksum) throw new Error("BACKUP_CHECKSUM_MISMATCH");
}

export function createD1RecoveryStores({ db, clock = () => new Date().toISOString(), idFactory = () => crypto.randomUUID() }) {
  if (!db || typeof db.prepare !== "function" || typeof db.batch !== "function") throw new TypeError("A Cloudflare D1 binding is required");

  const inboxStore = {
    async recordNotifications({ accountIds, notificationHash, receivedAt = clock() }) {
      validateId(notificationHash, "notificationHash");
      if (!Array.isArray(accountIds) || accountIds.some((id) => typeof id !== "string" || !id.length)) throw new TypeError("accountIds must be non-empty strings");
      const unique = [...new Set(accountIds)], batch = [];
      for (const accountId of unique) {
        batch.push(stmt(db, "INSERT OR IGNORE INTO sync_accounts(account_id,updated_at) VALUES(?,?)", [accountId,receivedAt]));
        batch.push(stmt(db, "INSERT OR IGNORE INTO dropbox_notification_inbox(account_id,notification_hash,received_at) VALUES(?,?,?)", [accountId,notificationHash,receivedAt]));
      }
      if (batch.length) await db.batch(batch);
      return { recordedAccounts: unique.length, notificationHash };
    },
    async listPending({ limit = 100 } = {}) {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000) throw new TypeError("limit must be between 1 and 1000");
      return rows(await stmt(db, `SELECT account_id AS accountId,notification_hash AS notificationHash,received_at AS receivedAt,attempts
        FROM dropbox_notification_inbox WHERE processed_at IS NULL ORDER BY received_at,account_id LIMIT ?`, [limit]).all());
    },
    async markProcessed({ accountId, notificationHash, processedAt = clock() }) {
      validateId(accountId, "accountId"); validateId(notificationHash, "notificationHash");
      await stmt(db, `UPDATE dropbox_notification_inbox SET processed_at=?,last_error=NULL
        WHERE account_id=? AND notification_hash=?`, [processedAt,accountId,notificationHash]).run();
    },
    async markFailed({ accountId, notificationHash, error, attemptedAt = clock() }) {
      validateId(accountId, "accountId"); validateId(notificationHash, "notificationHash");
      const message = String(error?.message ?? error ?? "unknown error").slice(0, 500);
      await stmt(db, `UPDATE dropbox_notification_inbox SET attempts=attempts+1,last_error=?
        WHERE account_id=? AND notification_hash=? AND processed_at IS NULL`, [message,accountId,notificationHash]).run();
    },
    async listAccountsNeedingReconciliation({ afterAccountId = "", limit = 100 } = {}) {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000) throw new TypeError("limit must be between 1 and 1000");
      return rows(await stmt(db, `SELECT account_id AS accountId FROM sync_accounts
        WHERE account_id>? AND cursor IS NOT NULL ORDER BY account_id LIMIT ?`, [afterAccountId,limit]).all());
    }
  };

  const backupStore = {
    async begin({ accountId, sessionId = idFactory(), startedAt = clock() }) {
      validateId(accountId, "accountId");
      const account = await stmt(db, "SELECT account_id FROM sync_accounts WHERE account_id=?", [accountId]).first();
      if (!account) throw new Error("BACKUP_ACCOUNT_NOT_FOUND");
      await stmt(db, `INSERT INTO sync_recovery_sessions(session_id,account_id,mode,state,schema_version,started_at)
        VALUES(?,?,'BACKUP','RUNNING',?,?)`, [sessionId,accountId,SCHEMA_VERSION,startedAt]).run();
      return { sessionId, accountId, tables: EXPORT_ORDER };
    },
    async exportPage({ sessionId, table, after = null, limit = 200, createdAt = clock() }) {
      validateId(sessionId, "sessionId");
      const spec = TABLES[table];
      if (!spec) throw new Error("BACKUP_TABLE_NOT_ALLOWED");
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500) throw new TypeError("limit must be between 1 and 500");
      const session = await stmt(db, "SELECT account_id AS accountId,state,mode FROM sync_recovery_sessions WHERE session_id=?", [sessionId]).first();
      if (!session || session.mode !== "BACKUP" || session.state !== "RUNNING") throw new Error("BACKUP_SESSION_NOT_RUNNING");
      await assertPriorTablesComplete(db,sessionId,table);
      const progress = await getProgress(db,sessionId,table);
      if (progress?.isComplete === 1) throw new Error("BACKUP_TABLE_ALREADY_COMPLETE");
      if ((progress?.lastKey ?? null) !== after) throw new Error("BACKUP_CURSOR_MISMATCH");
      let query, values;
      if (table === "accounts") { query = "SELECT * FROM sync_accounts WHERE account_id=?"; values = [session.accountId]; }
      else { query = `SELECT * FROM ${spec.table} WHERE account_id=? AND ${spec.key}>? ORDER BY ${spec.key} LIMIT ?`; values = [session.accountId,after ?? "",limit + 1]; }
      const found = rows(await stmt(db,query,values).all());
      const hasMore = table !== "accounts" && found.length > limit;
      const records = hasMore ? found.slice(0,limit) : found;
      const nextAfter = records.length && spec.key ? String(records[records.length - 1][spec.key]) : null;
      const unsigned = { format:"aio-d1-backup-page",schemaVersion:SCHEMA_VERSION,sessionId,accountId:session.accountId,table,after,nextAfter,hasMore,createdAt,records };
      return { ...unsigned, checksum: await digest(stableJson(unsigned)) };
    },
    async acknowledgeExportPage({ sessionId, page }) {
      verifyPageEnvelope(page,sessionId); await verifyChecksum(page);
      if (!TABLES[page.table]) throw new Error("BACKUP_TABLE_NOT_ALLOWED");
      const session = await stmt(db,"SELECT account_id AS accountId,mode,state FROM sync_recovery_sessions WHERE session_id=?",[sessionId]).first();
      if (!session || session.mode!=="BACKUP" || session.state!=="RUNNING" || session.accountId!==page.accountId) throw new Error("BACKUP_SESSION_NOT_RUNNING");
      await assertPriorTablesComplete(db,sessionId,page.table);
      const progress=await getProgress(db,sessionId,page.table);
      if ((progress?.lastKey ?? null)!==page.after || progress?.isComplete===1) throw new Error("BACKUP_CURSOR_MISMATCH");
      await stmt(db,`INSERT INTO sync_recovery_table_progress(session_id,table_name,last_key,page_count,is_complete,updated_at)
        VALUES(?,?,?,?,?,?) ON CONFLICT(session_id,table_name) DO UPDATE SET last_key=excluded.last_key,
        page_count=sync_recovery_table_progress.page_count+1,is_complete=excluded.is_complete,updated_at=excluded.updated_at`,
      [sessionId,page.table,page.nextAfter,(progress?.pageCount ?? 0)+1,page.hasMore?0:1,clock()]).run();
      return { acknowledged:true,table:page.table,complete:!page.hasMore };
    },
    async complete({ sessionId, completedAt = clock() }) {
      const progress=rows(await stmt(db,"SELECT table_name,is_complete FROM sync_recovery_table_progress WHERE session_id=?",[sessionId]).all());
      if (EXPORT_ORDER.some((table)=>!progress.some((p)=>p.table_name===table && p.is_complete===1))) throw new Error("BACKUP_INCOMPLETE");
      const result = await stmt(db, "UPDATE sync_recovery_sessions SET state='COMPLETE',completed_at=? WHERE session_id=? AND mode='BACKUP' AND state='RUNNING'", [completedAt,sessionId]).run();
      if ((result?.meta?.changes ?? 0) !== 1) throw new Error("BACKUP_SESSION_NOT_RUNNING");
    }
  };

  const restoreStore = {
    async begin({ accountId, sessionId = idFactory(), startedAt = clock() }) {
      validateId(accountId, "accountId");
      if (await stmt(db, "SELECT account_id FROM sync_accounts WHERE account_id=?", [accountId]).first()) throw new Error("RESTORE_TARGET_NOT_EMPTY");
      await stmt(db, `INSERT INTO sync_recovery_sessions(session_id,account_id,mode,state,schema_version,started_at)
        VALUES(?,?,'RESTORE','RUNNING',?,?)`, [sessionId,accountId,SCHEMA_VERSION,startedAt]).run();
      return { sessionId, accountId };
    },
    async restorePage({ sessionId, page }) {
      verifyPageEnvelope(page,sessionId); await verifyChecksum(page);
      const session = await stmt(db, "SELECT account_id AS accountId,state,mode FROM sync_recovery_sessions WHERE session_id=?", [sessionId]).first();
      if (!session || session.mode !== "RESTORE" || session.state !== "RUNNING" || session.accountId !== page.accountId) throw new Error("RESTORE_SESSION_INVALID");
      const spec = TABLES[page.table];
      if (!spec || !Array.isArray(page.records)) throw new Error("BACKUP_TABLE_INVALID");
      await assertPriorTablesComplete(db,sessionId,page.table);
      const progress=await getProgress(db,sessionId,page.table);
      if ((progress?.lastKey ?? null)!==page.after || progress?.isComplete===1) throw new Error("RESTORE_CURSOR_MISMATCH");
      const existingAccount = await stmt(db, "SELECT account_id FROM sync_accounts WHERE account_id=?", [page.accountId]).first();
      if (page.table === "accounts" && existingAccount) throw new Error("RESTORE_TARGET_NOT_EMPTY");
      if (page.table !== "accounts" && !existingAccount) throw new Error("RESTORE_ACCOUNT_ROW_REQUIRED_FIRST");
      const batch = page.records.map((record) => {
        if (record.account_id !== page.accountId) throw new Error("BACKUP_ACCOUNT_MISMATCH");
        const values = spec.columns.map((column) => record[column] ?? null);
        const verb = page.table === "accounts" ? "INSERT INTO" : "INSERT OR REPLACE INTO";
        return stmt(db, `${verb} ${spec.table}(${spec.columns.join(",")}) VALUES(${spec.columns.map(()=>"?").join(",")})`, values);
      });
      batch.push(stmt(db,`INSERT INTO sync_recovery_table_progress(session_id,table_name,last_key,page_count,is_complete,updated_at)
        VALUES(?,?,?,?,?,?) ON CONFLICT(session_id,table_name) DO UPDATE SET last_key=excluded.last_key,
        page_count=sync_recovery_table_progress.page_count+1,is_complete=excluded.is_complete,updated_at=excluded.updated_at`,
      [sessionId,page.table,page.nextAfter,(progress?.pageCount ?? 0)+1,page.hasMore?0:1,clock()]));
      await db.batch(batch);
      return { restoredRecords: page.records.length, table: page.table, complete:!page.hasMore };
    },
    async complete({ sessionId, completedAt = clock() }) {
      const progress=rows(await stmt(db,"SELECT table_name,is_complete FROM sync_recovery_table_progress WHERE session_id=?",[sessionId]).all());
      if (EXPORT_ORDER.some((table)=>!progress.some((p)=>p.table_name===table && p.is_complete===1))) throw new Error("RESTORE_INCOMPLETE");
      const result = await stmt(db, "UPDATE sync_recovery_sessions SET state='COMPLETE',completed_at=? WHERE session_id=? AND mode='RESTORE' AND state='RUNNING'", [completedAt,sessionId]).run();
      if ((result?.meta?.changes ?? 0) !== 1) throw new Error("RESTORE_SESSION_NOT_RUNNING");
    }
  };
  return { inboxStore, backupStore, restoreStore };
}

export async function replayPendingDropboxNotifications({ inboxStore, processAccount, limit = 100 }) {
  if (!inboxStore || typeof inboxStore.listPending !== "function" || typeof processAccount !== "function") throw new TypeError("inboxStore and processAccount are required");
  const pending = await inboxStore.listPending({ limit });
  const result = { scanned: pending.length, processed: 0, failed: 0 };
  for (const item of pending) {
    try {
      await processAccount(item.accountId);
      await inboxStore.markProcessed({ accountId: item.accountId, notificationHash: item.notificationHash });
      result.processed += 1;
    } catch (error) {
      await inboxStore.markFailed({ accountId: item.accountId, notificationHash: item.notificationHash, error });
      result.failed += 1;
    }
  }
  return result;
}

export async function reconcileRegisteredDropboxAccounts({ inboxStore, processAccount, pageSize = 100 }) {
  if (!inboxStore || typeof inboxStore.listAccountsNeedingReconciliation !== "function" || typeof processAccount !== "function") throw new TypeError("inboxStore and processAccount are required");
  let afterAccountId = "", scanned = 0, processed = 0, failed = 0;
  while (true) {
    const accounts = await inboxStore.listAccountsNeedingReconciliation({ afterAccountId,limit:pageSize });
    if (!accounts.length) break;
    for (const item of accounts) {
      try { await processAccount(item.accountId); processed += 1; }
      catch { failed += 1; }
      scanned += 1; afterAccountId = item.accountId;
    }
    if (accounts.length < pageSize) break;
  }
  return { scanned, processed, failed };
}
