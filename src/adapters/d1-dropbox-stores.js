const encoder = new TextEncoder();

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function requiredString(value, name) {
  if (typeof value !== "string" || value.length === 0) throw new TypeError(`${name} must be a non-empty string`);
  return value;
}

function statement(db, sql, values = []) {
  return db.prepare(sql).bind(...values);
}

function entryFields(entry) {
  const tag = entry?.[".tag"] ?? (entry?.deleted ? "deleted" : "file");
  const fileId = entry?.id ?? entry?.file_id;
  requiredString(fileId, "entry.id");
  requiredString(tag, "entry tag");
  return {
    fileId,
    tag,
    rev: entry?.rev ?? null,
    pathLower: entry?.path_lower ?? null,
    name: entry?.name ?? null,
    deleted: tag === "deleted" ? 1 : 0,
    serverModified: entry?.server_modified ?? null,
    contentHash: entry?.content_hash ?? null,
    metadata: JSON.stringify(entry)
  };
}

function accountUpsert(db, accountId, cursor, now, state = "SYNCING") {
  return statement(db, `INSERT INTO sync_accounts(account_id,cursor,cursor_version,sync_state,updated_at)
    VALUES(?,?,1,?,?)
    ON CONFLICT(account_id) DO UPDATE SET cursor=excluded.cursor,
      cursor_version=sync_accounts.cursor_version+1,sync_state=excluded.sync_state,updated_at=excluded.updated_at`,
  [accountId, cursor, state, now]);
}

export function createD1DropboxStores({ db, clock = () => new Date().toISOString(), tokenFactory = () => crypto.randomUUID(), leaseTtlMs = 300_000 }) {
  if (!db || typeof db.prepare !== "function" || typeof db.batch !== "function") throw new TypeError("A Cloudflare D1 binding is required");
  if (!Number.isSafeInteger(leaseTtlMs) || leaseTtlMs < 5_000) throw new TypeError("leaseTtlMs must be at least 5000");

  const cursorStore = {
    async get(accountId) {
      requiredString(accountId, "accountId");
      const row = await statement(db, "SELECT cursor FROM sync_accounts WHERE account_id=?", [accountId]).first();
      return row?.cursor ?? null;
    }
  };

  const manifestStore = {
    async getActiveSnapshot(accountId) {
      requiredString(accountId, "accountId");
      return await statement(db, `SELECT s.snapshot_id AS snapshotId,s.last_cursor AS cursor
        FROM sync_accounts a JOIN sync_snapshots s ON s.snapshot_id=a.snapshot_id
        WHERE a.account_id=? AND s.state='BUILDING'`, [accountId]).first();
    },

    async persistPageAndAdvanceCursor({ accountId, entries = [], cursor, observedAt = clock(), bootstrap = false }) {
      requiredString(accountId, "accountId"); requiredString(cursor, "cursor");
      const before = await cursorStore.get(accountId);
      const batch = [accountUpsert(db, accountId, cursor, observedAt, bootstrap ? "BOOTSTRAP" : "SYNCING")];
      for (const entry of entries) {
        const item = entryFields(entry);
        const key = await sha256(JSON.stringify([accountId, cursor, item.fileId, item.rev ?? "", item.tag]));
        batch.push(statement(db, `INSERT OR IGNORE INTO sync_idempotency
          (idempotency_key,account_id,cursor_fingerprint,file_id,rev,entry_tag,processed_at)
          VALUES(?,?,?,?,?,?,?)`, [key, accountId, await sha256(cursor), item.fileId, item.rev, item.tag, observedAt]));
        batch.push(statement(db, `INSERT INTO file_manifest
          (account_id,file_id,rev,path_lower,name,entry_tag,is_deleted,server_modified,content_hash,metadata_json,first_seen_at,last_seen_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(account_id,file_id) DO UPDATE SET
          rev=excluded.rev,path_lower=excluded.path_lower,name=excluded.name,entry_tag=excluded.entry_tag,
          is_deleted=excluded.is_deleted,server_modified=excluded.server_modified,content_hash=excluded.content_hash,
          metadata_json=excluded.metadata_json,last_seen_at=excluded.last_seen_at`,
        [accountId,item.fileId,item.rev,item.pathLower,item.name,item.tag,item.deleted,item.serverModified,item.contentHash,item.metadata,observedAt,observedAt]));
      }
      batch.push(statement(db, `INSERT INTO sync_audit(account_id,event_type,cursor_before,cursor_after,item_count,details_json,created_at)
        VALUES(?,?,?,?,?,?,?)`, [accountId, bootstrap ? "BOOTSTRAP_PAGE_COMMITTED" : "CHANGE_PAGE_COMMITTED", before, cursor, entries.length, "{}", observedAt]));
      await db.batch(batch);
      return { accountId, cursor, persistedEntries: entries.length };
    },

    // A reset snapshot is staged separately. No existing manifest row is tombstoned
    // until the final page is durably committed.
    async beginSnapshot({ accountId, snapshotId = tokenFactory(), reason = "CURSOR_RESET", observedAt = clock() }) {
      requiredString(accountId, "accountId");
      const row = await statement(db, "SELECT snapshot_generation FROM sync_accounts WHERE account_id=?", [accountId]).first();
      const generation = (row?.snapshot_generation ?? 0) + 1;
      await db.batch([
        statement(db, "UPDATE sync_snapshots SET state='ABORTED',completed_at=? WHERE account_id=? AND state='BUILDING'", [observedAt,accountId]),
        statement(db, `INSERT INTO sync_accounts(account_id,cursor,cursor_version,snapshot_generation,snapshot_id,sync_state,updated_at)
          VALUES(?,NULL,0,?,?,?,?) ON CONFLICT(account_id) DO UPDATE SET
          snapshot_generation=excluded.snapshot_generation,snapshot_id=excluded.snapshot_id,
          sync_state=excluded.sync_state,updated_at=excluded.updated_at`,
        [accountId,generation,snapshotId,"RESET_RECONCILIATION",observedAt]),
        statement(db, "INSERT INTO sync_snapshots(snapshot_id,account_id,generation,state,started_at) VALUES(?,?,?,'BUILDING',?)",
          [snapshotId,accountId,generation,observedAt]),
        statement(db, "INSERT INTO sync_audit(account_id,event_type,details_json,created_at) VALUES(?,?,?,?)",
          [accountId,"SNAPSHOT_STARTED",JSON.stringify({snapshotId,reason,generation}),observedAt])
      ]);
      return { snapshotId, generation };
    },

    async persistSnapshotPageAndAdvanceCursor({ accountId, snapshotId, entries = [], cursor, hasMore = false, observedAt = clock() }) {
      requiredString(accountId, "accountId"); requiredString(snapshotId, "snapshotId"); requiredString(cursor, "cursor");
      const snapshot = await statement(db, "SELECT generation,state FROM sync_snapshots WHERE snapshot_id=? AND account_id=?", [snapshotId,accountId]).first();
      if (!snapshot || snapshot.state !== "BUILDING") throw new Error("SNAPSHOT_NOT_BUILDING");
      const batch = [];
      for (const entry of entries) {
        const item = entryFields(entry);
        batch.push(statement(db, `INSERT INTO file_manifest
          (account_id,file_id,rev,path_lower,name,entry_tag,is_deleted,server_modified,content_hash,metadata_json,seen_generation,first_seen_at,last_seen_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(account_id,file_id) DO UPDATE SET rev=excluded.rev,path_lower=excluded.path_lower,
          name=excluded.name,entry_tag=excluded.entry_tag,is_deleted=excluded.is_deleted,
          server_modified=excluded.server_modified,content_hash=excluded.content_hash,
          metadata_json=excluded.metadata_json,seen_generation=excluded.seen_generation,last_seen_at=excluded.last_seen_at`,
        [accountId,item.fileId,item.rev,item.pathLower,item.name,item.tag,item.deleted,item.serverModified,item.contentHash,item.metadata,snapshot.generation,observedAt,observedAt]));
      }
      batch.push(statement(db, "UPDATE sync_snapshots SET last_cursor=? WHERE snapshot_id=? AND state='BUILDING'", [cursor,snapshotId]));
      batch.push(accountUpsert(db, accountId, cursor, observedAt, hasMore ? "RESET_RECONCILIATION" : "SYNCING"));
      batch.push(statement(db, "INSERT INTO sync_audit(account_id,event_type,cursor_after,item_count,details_json,created_at) VALUES(?,?,?,?,?,?)",
        [accountId,"SNAPSHOT_PAGE_COMMITTED",cursor,entries.length,JSON.stringify({snapshotId,hasMore}),observedAt]));
      if (!hasMore) {
        batch.push(statement(db, "UPDATE file_manifest SET is_deleted=1,entry_tag='deleted',last_seen_at=? WHERE account_id=? AND seen_generation<>? AND is_deleted=0",
          [observedAt,accountId,snapshot.generation]));
        batch.push(statement(db, "UPDATE sync_snapshots SET state='COMPLETE',completed_at=? WHERE snapshot_id=? AND state='BUILDING'",
          [observedAt,snapshotId]));
        batch.push(statement(db, "UPDATE sync_accounts SET snapshot_id=NULL,sync_state='IDLE',updated_at=? WHERE account_id=? AND snapshot_id=?",
          [observedAt,accountId,snapshotId]));
        batch.push(statement(db, "INSERT INTO sync_audit(account_id,event_type,cursor_after,details_json,created_at) VALUES(?,?,?,?,?)",
          [accountId,"SNAPSHOT_RECONCILED",cursor,JSON.stringify({snapshotId,generation:snapshot.generation}),observedAt]));
      }
      await db.batch(batch);
      return { accountId, snapshotId, cursor, persistedEntries: entries.length, complete: !hasMore };
    }
  };

  const lease = {
    async withAccountLock(accountId, fn) {
      requiredString(accountId, "accountId");
      const now = clock(), expires = new Date(Date.parse(now) + leaseTtlMs).toISOString(), token = tokenFactory();
      await db.batch([
        statement(db, "INSERT OR IGNORE INTO sync_accounts(account_id,updated_at) VALUES(?,?)", [accountId,now]),
        statement(db, `INSERT INTO sync_account_leases(account_id,lease_token,lease_expires_at,acquired_at)
          VALUES(?,?,?,?) ON CONFLICT(account_id) DO UPDATE SET lease_token=excluded.lease_token,
          lease_expires_at=excluded.lease_expires_at,acquired_at=excluded.acquired_at
          WHERE sync_account_leases.lease_expires_at<=?`, [accountId,token,expires,now,now])
      ]);
      const acquired = await statement(db, "SELECT lease_token FROM sync_account_leases WHERE account_id=?", [accountId]).first();
      if (acquired?.lease_token !== token) throw new Error("ACCOUNT_LOCK_BUSY");
      const renew = async () => {
        const renewedAt = clock();
        const renewedUntil = new Date(Date.parse(renewedAt) + leaseTtlMs).toISOString();
        const result = await statement(db, `UPDATE sync_account_leases SET lease_expires_at=?
          WHERE account_id=? AND lease_token=? AND lease_expires_at>?`,
        [renewedUntil,accountId,token,renewedAt]).run();
        if ((result?.meta?.changes ?? 0) !== 1) throw new Error("ACCOUNT_LOCK_LOST");
        return renewedUntil;
      };
      try { return await fn({ renew }); }
      finally {
        await statement(db, "DELETE FROM sync_account_leases WHERE account_id=? AND lease_token=?", [accountId,token]).run();
      }
    }
  };

  return { cursorStore, manifestStore, lease };
}
