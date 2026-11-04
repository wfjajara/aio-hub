-- AIO Digital Office — durable webhook inbox and recovery sessions v0.2
-- Apply only after explicit authorization to a Cloudflare D1 database.
CREATE TABLE IF NOT EXISTS dropbox_notification_inbox (
  account_id TEXT NOT NULL,
  notification_hash TEXT NOT NULL,
  received_at TEXT NOT NULL,
  processed_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  PRIMARY KEY (account_id, notification_hash),
  FOREIGN KEY (account_id) REFERENCES sync_accounts(account_id)
);
CREATE INDEX IF NOT EXISTS idx_dropbox_inbox_pending
  ON dropbox_notification_inbox(processed_at, received_at, account_id);

-- Recovery session is intentionally independent of sync_accounts so restore can
-- create its guard before the target account row exists.
CREATE TABLE IF NOT EXISTS sync_recovery_sessions (
  session_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('BACKUP','RESTORE')),
  state TEXT NOT NULL CHECK (state IN ('RUNNING','COMPLETE','FAILED')),
  schema_version INTEGER NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  details_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_recovery_sessions_account
  ON sync_recovery_sessions(account_id, started_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_recovery_one_active_restore
  ON sync_recovery_sessions(account_id)
  WHERE mode='RESTORE' AND state='RUNNING';

CREATE TABLE IF NOT EXISTS sync_recovery_table_progress (
  session_id TEXT NOT NULL,
  table_name TEXT NOT NULL CHECK (table_name IN ('accounts','snapshots','manifest','idempotency','audit','inbox')),
  last_key TEXT,
  page_count INTEGER NOT NULL DEFAULT 0,
  is_complete INTEGER NOT NULL DEFAULT 0 CHECK (is_complete IN (0,1)),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (session_id, table_name),
  FOREIGN KEY (session_id) REFERENCES sync_recovery_sessions(session_id) ON DELETE CASCADE
);
