-- NEG-40 LINE login: account links, extra device tokens, merge backups and log, tombstone columns.
-- Same statements as src/lib/lineLink.ts LINE_TABLES_SQL / LINE_COLUMNS_SQL; the Worker also runs them on first use,
-- so deploying the Worker before this file is safe. The ALTERs fail with "duplicate column name" on a second run
-- and change nothing. No tokens are stored in plain text: player_tokens keeps SHA-256 hashes only.

CREATE TABLE IF NOT EXISTS player_tokens (
  token_hash  TEXT PRIMARY KEY,          -- SHA-256 (hex) of an extra NES bearer token
  playerId    TEXT NOT NULL,             -- the player it authenticates as (a merged player's token points at the primary)
  kind        TEXT NOT NULL DEFAULT 'device', -- line (LINE sign-in on another device) | merged (old token of a merged player)
  from_player TEXT,                      -- the merged player the token came from
  created_at  INTEGER NOT NULL,
  last_seen   INTEGER
);
CREATE INDEX IF NOT EXISTS player_tokens_player ON player_tokens (playerId);

CREATE TABLE IF NOT EXISTS player_line_links (
  line_subject  TEXT PRIMARY KEY,        -- LINE user id from kido-auth myAuthAccount.linkedProviders
  playerId      TEXT NOT NULL,           -- the first bound (primary) player
  kido_sub      TEXT,                    -- kido-auth account id (audit only)
  bound_at      INTEGER NOT NULL,
  last_login_at INTEGER
);
CREATE INDEX IF NOT EXISTS player_line_links_player ON player_line_links (playerId);

-- Merge confirm ticket (10 minutes) between the LINE callback and the confirm sheet. Hash only.
CREATE TABLE IF NOT EXISTS player_line_pending (
  ticket_hash  TEXT PRIMARY KEY,
  line_subject TEXT NOT NULL,
  kido_sub     TEXT,
  playerId     TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL
);

-- Durable copy of every row a merge touches, written before the merge. Never deleted in v1.
CREATE TABLE IF NOT EXISTS player_merge_backups (
  id         TEXT PRIMARY KEY,
  merge_id   TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  data_json  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS player_merges (
  id           TEXT PRIMARY KEY,
  line_subject TEXT NOT NULL,
  primary_id   TEXT NOT NULL,
  source_id    TEXT NOT NULL,
  kind         TEXT NOT NULL DEFAULT 'merge', -- merge | empty-primary
  ruleset      TEXT NOT NULL,                 -- src/lib/lineMerge.ts MERGE_RULESET
  backup_id    TEXT,
  summary_json TEXT,                          -- before/after streak, best, items; no tokens
  started_at   INTEGER NOT NULL,
  finished_at  INTEGER
);
CREATE INDEX IF NOT EXISTS player_merges_primary ON player_merges (primary_id);

ALTER TABLE players ADD COLUMN merged_into TEXT;
ALTER TABLE players ADD COLUMN merged_at INTEGER;
