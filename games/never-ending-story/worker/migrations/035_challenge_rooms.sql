-- nes-challenge-room-code-6char: short 6-character Crockford Base32 Challenge Room codes (/never/c/XXXXXX).
-- Leaderboard (DO) <-> Challenge -> (Stage | Game | Event). The Worker also creates this table on first use.
CREATE TABLE IF NOT EXISTS challenge_rooms (
  code TEXT PRIMARY KEY,
  target_type TEXT NOT NULL,
  game_id TEXT NOT NULL,
  world_id TEXT,
  season_id TEXT,
  payload_json TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS challenge_rooms_fingerprint ON challenge_rooms (fingerprint);
