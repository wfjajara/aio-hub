-- AIO Digital Office Dropbox Sync Engine — D1 schema v0.1
-- Apply only to an explicitly authorized Cloudflare D1 database.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sync_accounts (
  account_id TEXT PRIMARY KEY,
  cursor TEXT,
  cursor_version INTEGER NOT NULL DEFAULT 0,
  snapshot_id TEXT,
  snapshot_generation INTEGER NOT NULL DEFAULT 0,
  sync_state TEXT NOT NULL DEFAULT 'IDLE' CHECK (sync_state IN ('IDLE','BOOTSTRAP','RESET_RECONCILIATION','SYNCING','ERROR')),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS file_manifest (
  account_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  rev TEXT,
  path_lower TEXT,
  name TEXT,
  entry_tag TEXT NOT NULL,
  is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0,1)),
  server_modified TEXT,
  content_hash TEXT,
  metadata_json TEXT NOT NULL,
  seen_generation INTEGER NOT NULL DEFAULT 0,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (account_id, file_id),
  FOREIGN KEY (account_id) REFERENCES sync_accounts(account_id)
);
CREATE INDEX IF NOT EXISTS idx_manifest_account_path ON file_manifest(account_id, path_lower);
CREATE INDEX IF NOT EXISTS idx_manifest_account_generation ON file_manifest(account_id, seen_generation);

CREATE TABLE IF NOT EXISTS sync_idempotency (
  idempotency_key TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  cursor_fingerprint TEXT NOT NULL,
  file_id TEXT NOT NULL,
  rev TEXT,
  entry_tag TEXT NOT NULL,
  processed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_idempotency_account_time ON sync_idempotency(account_id, processed_at);

CREATE TABLE IF NOT EXISTS sync_account_leases (
  account_id TEXT PRIMARY KEY,
  lease_token TEXT NOT NULL,
  lease_expires_at TEXT NOT NULL,
  acquired_at TEXT NOT NULL,
  FOREIGN KEY (account_id) REFERENCES sync_accounts(account_id)
);

CREATE TABLE IF NOT EXISTS sync_snapshots (
  snapshot_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  generation INTEGER NOT NULL,
  last_cursor TEXT,
  state TEXT NOT NULL CHECK (state IN ('BUILDING','COMPLETE','ABORTED')),
  started_at TEXT NOT NULL,
  completed_at TEXT,
  FOREIGN KEY (account_id) REFERENCES sync_accounts(account_id)
);
CREATE INDEX IF NOT EXISTS idx_snapshots_account_state ON sync_snapshots(account_id, state);

CREATE TABLE IF NOT EXISTS sync_audit (
  audit_id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  cursor_before TEXT,
  cursor_after TEXT,
  item_count INTEGER NOT NULL DEFAULT 0,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  FOREIGN KEY (account_id) REFERENCES sync_accounts(account_id)
);
CREATE INDEX IF NOT EXISTS idx_sync_audit_account_time ON sync_audit(account_id, created_at);
