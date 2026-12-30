-- A late successful verification cannot refund an attempt made after an unlock.
ALTER TABLE rate_limits ADD COLUMN login_generation INTEGER NOT NULL DEFAULT 0;
CREATE TABLE login_unlocks (
 id TEXT PRIMARY KEY,
 actor_id TEXT NOT NULL,
 target_id TEXT NOT NULL,
 window_start INTEGER NOT NULL,
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 UNIQUE(target_id,window_start)
);
