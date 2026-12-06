-- 0.10.0 achievements (gamification 1.2.0), part 1: data-driven definitions + room for scoped / unique-winner grants.
-- Apply to prod D1 only at release. NOT re-runnable (ALTER TABLE ADD COLUMN), like 014 and 015b.
-- Streak tiers 7/14/30/60/90 days; only the 7-day tier pays (1 Streak Coin). Existing players start with 0 clean days.

CREATE TABLE IF NOT EXISTS achievement_defs (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  "key"          TEXT NOT NULL UNIQUE,            -- stable slug; player_achievements.achievement_id stores it ('streak-7-row')
  kind           TEXT NOT NULL,                   -- trigger type: 'streak_days' today; a feature adds one by calling evaluate()
  threshold      INTEGER NOT NULL DEFAULT 1 CHECK (threshold >= 1),   -- days / count the progress value must reach
  scope          TEXT NOT NULL DEFAULT 'player' CHECK (scope IN ('player','global')),
  scope_key      TEXT,                            -- NULL = any scope key the caller passes (e.g. each game); set = that key only
  period         TEXT NOT NULL DEFAULT 'none' CHECK (period IN ('none','day','week','month')),   -- window, Asia/Bangkok
  repeatable     INTEGER NOT NULL DEFAULT 0 CHECK (repeatable IN (0,1)),   -- 1: again each run (streak) or window; 0: once
  unique_winner  INTEGER NOT NULL DEFAULT 0 CHECK (unique_winner IN (0,1)),-- 1: ONE player per (key, scope key, window)
  reward_type    TEXT,                            -- 'streak_coin' first; NULL = no reward yet
  reward_amount  INTEGER,
  active         INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  sort           INTEGER NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  CHECK ((reward_type IS NULL AND reward_amount IS NULL) OR (reward_type IS NOT NULL AND reward_amount IS NOT NULL AND reward_amount >= 1)),
  CHECK (unique_winner = 0 OR scope = 'global')
);

-- Grants: scope_key / exclusive back the unique-winner kind (one holder per key and window, race-safe).
ALTER TABLE player_achievements ADD COLUMN scope_key TEXT NOT NULL DEFAULT '';
ALTER TABLE player_achievements ADD COLUMN exclusive INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX IF NOT EXISTS player_achievements_exclusive
  ON player_achievements (achievement_id, tier, scope_key, period_key) WHERE exclusive = 1;

-- Seed (the 020 shape of src/modules/gamification/achievements.json "1.2.0".rules; 021 adds metric_key / tier). OR IGNORE keeps later admin edits.
INSERT OR IGNORE INTO achievement_defs ("key", kind, threshold, scope, scope_key, period, repeatable, unique_winner, reward_type, reward_amount, active, sort, created_at, updated_at)
SELECT v.*, CAST(strftime('%s','now') AS INTEGER) * 1000, CAST(strftime('%s','now') AS INTEGER) * 1000 FROM (VALUES
  ('streak-7-row', 'streak_days', 7, 'player', NULL, 'none', 1, 0, 'streak_coin', 1, 1, 10),
  ('streak-14-row', 'streak_days', 14, 'player', NULL, 'none', 1, 0, NULL, NULL, 1, 20),
  ('streak-30-row', 'streak_days', 30, 'player', NULL, 'none', 1, 0, NULL, NULL, 1, 30),
  ('streak-60-row', 'streak_days', 60, 'player', NULL, 'none', 1, 0, NULL, NULL, 1, 40),
  ('streak-90-row', 'streak_days', 90, 'player', NULL, 'none', 1, 0, NULL, NULL, 1, 50)
) AS v;
