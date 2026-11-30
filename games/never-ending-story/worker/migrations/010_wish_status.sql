-- 0.8.1: wish status (new -> accepted|rejected -> in_progress(story) -> released(version)), wish audit log, NES system accounts.
-- Existing rows become 'new' via the column default. The Worker also adds these on first use (src/modules/god/wish.ts, serviceAccount.ts).
ALTER TABLE god_wishes ADD COLUMN status TEXT NOT NULL DEFAULT 'new';
ALTER TABLE god_wishes ADD COLUMN story_id TEXT;
ALTER TABLE god_wishes ADD COLUMN released_version TEXT;
ALTER TABLE god_wishes ADD COLUMN decided_at INTEGER;
ALTER TABLE god_wishes ADD COLUMN decided_by TEXT;
ALTER TABLE god_wishes ADD COLUMN progress_at INTEGER;
ALTER TABLE god_wishes ADD COLUMN released_at INTEGER;
CREATE INDEX IF NOT EXISTS god_wishes_status ON god_wishes (status, created_at);

CREATE TABLE IF NOT EXISTS god_wish_events (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  wish_id  TEXT NOT NULL,
  action   TEXT NOT NULL,
  actor    TEXT NOT NULL,
  detail   TEXT,
  at       INTEGER NOT NULL
);

-- Bot / system accounts. Only the SHA-256 hex of the bearer token is stored; the token is shown once on create/rotate.
CREATE TABLE IF NOT EXISTS service_accounts (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  role         TEXT NOT NULL DEFAULT 'system',
  scopes_json  TEXT NOT NULL,
  token_hash   TEXT NOT NULL UNIQUE,
  created_by   TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  rotated_at   INTEGER,
  last_used_at INTEGER,
  revoked_at   INTEGER
);
