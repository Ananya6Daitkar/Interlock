CREATE TABLE IF NOT EXISTS interlock_clients (
  token_hash TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  agent_id TEXT,
  role TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS interlock_clients_expiry ON interlock_clients(expires_at);
