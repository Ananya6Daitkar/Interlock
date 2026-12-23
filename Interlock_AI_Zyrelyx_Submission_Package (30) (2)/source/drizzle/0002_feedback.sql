CREATE TABLE IF NOT EXISTS interlock_feedback (
  receipt_hash TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  experience TEXT NOT NULL,
  interest TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS interlock_feedback_time ON interlock_feedback(created_at);
