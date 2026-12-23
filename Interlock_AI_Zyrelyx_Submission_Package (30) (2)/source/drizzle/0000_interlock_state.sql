CREATE TABLE IF NOT EXISTS interlock_runs (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 0,
  payload TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS interlock_runs_expiry ON interlock_runs(expires_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS interlock_receipts (
  id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS interlock_receipts_expiry ON interlock_receipts(expires_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS interlock_limits (
  id TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
