-- Migration 038: Season & fish collection (season 0.1.0).
-- season_fish_collection: how many fish of each species a player has in a season (counts only grow).
-- season_fish_ledger: one row per awarded win, idempotent by (player_id, award_id); also tells whether a
-- level/board was already cleared in the season (first-clear bonus) and supports the per-minute rate guard.
-- The Worker creates both tables on first use, so applying this file is optional.

CREATE TABLE IF NOT EXISTS season_fish_collection (
  player_id TEXT NOT NULL,
  season_id TEXT NOT NULL,
  species_id TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, season_id, species_id)
);

CREATE TABLE IF NOT EXISTS season_fish_ledger (
  player_id TEXT NOT NULL,
  award_id TEXT NOT NULL,
  season_id TEXT NOT NULL,
  game_id TEXT NOT NULL,
  level_id TEXT NOT NULL,
  drops_json TEXT NOT NULL,
  count INTEGER NOT NULL CHECK (count >= 1),
  first_clear INTEGER NOT NULL DEFAULT 0 CHECK (first_clear IN (0, 1)),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, award_id)
);
CREATE INDEX IF NOT EXISTS season_fish_ledger_level ON season_fish_ledger (player_id, season_id, game_id, level_id);
CREATE INDEX IF NOT EXISTS season_fish_ledger_time ON season_fish_ledger (player_id, created_at);
