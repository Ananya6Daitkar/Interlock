CREATE TABLE IF NOT EXISTS staging_deliveries (
  delivery_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  agent_id TEXT NOT NULL,
  tool TEXT NOT NULL,
  resource TEXT NOT NULL,
  applied_at INTEGER NOT NULL,
  UNIQUE(run_id,resource)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS staging_expiry ON staging_deliveries(applied_at);
