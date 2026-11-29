-- 0.7.0 score tags: which device, platform and browser a score came from, and whether keyboard assistance
-- (suggestions, autocorrect, paste, multi-character bursts) was used in a typing game.
-- All columns are nullable; rows written before 0.7.0 stay NULL. The Worker writes the tags best-effort,
-- so deploying the Worker before this file is safe (tags are just not stored until it runs).
-- The ALTERs fail with "duplicate column name" on a second run and change nothing.
-- user_agent is the request's User-Agent header (not the client's copy), cut to 512 characters. No tokens here.

ALTER TABLE runs ADD COLUMN device_type TEXT;        -- mobile | tablet | web
ALTER TABLE runs ADD COLUMN platform TEXT;           -- android | ios | ipados | windows | macos | linux | chromeos | other
ALTER TABLE runs ADD COLUMN display_mode TEXT;       -- standalone (installed app) | browser
ALTER TABLE runs ADD COLUMN user_agent TEXT;
ALTER TABLE runs ADD COLUMN autocomplete_used INTEGER; -- 1/0, typing games only
ALTER TABLE runs ADD COLUMN assisted_inputs INTEGER;   -- count, typing games only

-- Wins outside ranked runs (story, practice, typing, piano) with their score and the same tags.
CREATE TABLE IF NOT EXISTS win_reports (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  playerId          TEXT NOT NULL,
  game              TEXT NOT NULL,
  difficulty        TEXT,
  score             INTEGER,
  device_type       TEXT,
  platform          TEXT,
  display_mode      TEXT,
  user_agent        TEXT,
  autocomplete_used INTEGER,
  assisted_inputs   INTEGER,
  created_at        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS win_reports_player ON win_reports (playerId, created_at DESC);
CREATE INDEX IF NOT EXISTS win_reports_recent ON win_reports (created_at DESC);
