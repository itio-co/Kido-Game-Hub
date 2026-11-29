-- 0.7.1 share / referral links and the share-session leaderboard.
ALTER TABLE players ADD COLUMN referred_by_share_code TEXT;
ALTER TABLE players ADD COLUMN share_hide_name INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS shares (
  code TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  parent_share_code TEXT,
  root_share_code TEXT NOT NULL,
  depth INTEGER NOT NULL DEFAULT 0,
  module TEXT NOT NULL,
  module_version TEXT NOT NULL,
  setting_json TEXT NOT NULL,
  stats_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS shares_root ON shares (root_share_code, depth, created_at);
CREATE INDEX IF NOT EXISTS shares_player ON shares (player_id, created_at DESC);
CREATE INDEX IF NOT EXISTS shares_session ON shares (session_id);

CREATE TABLE IF NOT EXISTS share_visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  share_code TEXT NOT NULL,
  player_id TEXT,
  ip_hash TEXT,
  user_agent TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS share_visits_code ON share_visits (share_code, created_at DESC);

CREATE TABLE IF NOT EXISTS share_conversions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  share_code TEXT NOT NULL,
  player_id TEXT,
  kind TEXT NOT NULL,
  session_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS share_conversions_code ON share_conversions (share_code, kind, created_at DESC);
CREATE INDEX IF NOT EXISTS share_conversions_session ON share_conversions (session_id);

CREATE TABLE IF NOT EXISTS share_nonces (
  nonce TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  exp INTEGER NOT NULL
);
