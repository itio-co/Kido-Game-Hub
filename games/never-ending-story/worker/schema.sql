-- D1 schema for nes-game (Never Ending Story leaderboard). Idempotent.
CREATE TABLE IF NOT EXISTS players (
  playerId   TEXT PRIMARY KEY,
  nickname   TEXT NOT NULL DEFAULT '',
  token_hash TEXT,                 -- SHA-256 (hex) of the player's bearer token; NULL = unclaimed
  created_at INTEGER NOT NULL,
  last_seen  INTEGER NOT NULL,
  role            TEXT NOT NULL DEFAULT 'player', -- player | god | super_god (0.6.40); only God admin changes it
  role_updated_at INTEGER,                        -- ms, audit of the last role change
  role_updated_by TEXT,                           -- 'password' (God admin) or the super god's playerId
  merged_into     TEXT,                           -- NEG-40: set when this player was merged into another (tombstone)
  merged_at       INTEGER,
  referred_by_share_code TEXT,                    -- 0.7.1 first-touch share code
  share_hide_name INTEGER NOT NULL DEFAULT 0      -- 0.7.1 hide nickname on share links
);
CREATE TABLE IF NOT EXISTS runs (
  sessionId          TEXT PRIMARY KEY,
  playerId           TEXT NOT NULL,
  nickname           TEXT NOT NULL DEFAULT '',
  game               TEXT NOT NULL,
  difficulty         TEXT NOT NULL,
  seed               INTEGER NOT NULL,
  score              INTEGER NOT NULL,
  timeMs             INTEGER NOT NULL,
  version            TEXT NOT NULL DEFAULT '',
  ruleset            TEXT NOT NULL DEFAULT '', -- gameplay ruleset only; app version must not split boards
  ts                 INTEGER NOT NULL,
  challenger_session TEXT,
  integrity_ok       INTEGER NOT NULL DEFAULT 0,
  verified           INTEGER NOT NULL DEFAULT 0, -- 1 = submitted with the owner's bearer token
  created_at         INTEGER NOT NULL,
  -- 0.7.0 score tags (migration 007); NULL for older rows
  device_type        TEXT,
  platform           TEXT,
  display_mode       TEXT,
  user_agent         TEXT,
  autocomplete_used  INTEGER,
  assisted_inputs    INTEGER
);
CREATE INDEX IF NOT EXISTS runs_board ON runs (game, difficulty, verified, score DESC, timeMs ASC);
CREATE INDEX IF NOT EXISTS runs_ruleset_board ON runs (game, difficulty, ruleset, verified, score DESC, timeMs ASC);
CREATE INDEX IF NOT EXISTS runs_player ON runs (playerId, game, difficulty);
CREATE INDEX IF NOT EXISTS players_token ON players (token_hash);
-- Whole persisted save (nesg.player.v1 + stir-fry + eggs). Never contains the token.
CREATE TABLE IF NOT EXISTS player_state (
  playerId       TEXT PRIMARY KEY,
  schema_version INTEGER NOT NULL DEFAULT 1,
  state_json     TEXT NOT NULL,
  rev            INTEGER NOT NULL DEFAULT 0,
  updated_at     INTEGER NOT NULL
);
-- Per-event progress (e.g. case-01: evidence, poster shown, ending seen).
CREATE TABLE IF NOT EXISTS player_events (
  playerId      TEXT NOT NULL,
  eventId       TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'started', -- started | completed
  progress_json TEXT NOT NULL DEFAULT '{}',
  started_at    INTEGER NOT NULL,
  completed_at  INTEGER,
  updated_at    INTEGER NOT NULL,
  PRIMARY KEY (playerId, eventId)
);
-- The player's home room (my room): decor, theme, future placed/unlocked items.
CREATE TABLE IF NOT EXISTS player_home (
  playerId       TEXT PRIMARY KEY,
  schema_version INTEGER NOT NULL DEFAULT 1,
  room_json      TEXT NOT NULL,
  rev            INTEGER NOT NULL DEFAULT 0,
  updated_at     INTEGER NOT NULL
);
-- Daily streak (0.6.39): rules in src/lib/streak.ts, record_json = StreakRecord. The Worker also creates this on first use.
CREATE TABLE IF NOT EXISTS player_streak (
  playerId     TEXT PRIMARY KEY,
  record_json  TEXT NOT NULL,
  streak_count INTEGER NOT NULL DEFAULT 0,
  best         INTEGER NOT NULL DEFAULT 0,
  last_day     TEXT,                        -- Bangkok YYYY-MM-DD of the last covered day
  rev          INTEGER NOT NULL DEFAULT 0,
  updated_at   INTEGER NOT NULL
);
-- God Mode wishes: feature requests from the in-game God float. Rules in src/modules/god/wish.ts. The Worker also creates this on first use.
CREATE TABLE IF NOT EXISTS god_wishes (
  id           TEXT PRIMARY KEY,
  created_at   INTEGER NOT NULL,
  created_iso  TEXT NOT NULL,
  day_bkk      TEXT NOT NULL,
  text         TEXT NOT NULL,
  route        TEXT,
  screen       TEXT,
  title        TEXT,
  app_version  TEXT,
  modules_json TEXT,
  user_agent   TEXT,
  player_id    TEXT,
  player_role  TEXT,
  inspect_url  TEXT,
  inspect_exp  INTEGER,
  state_json   TEXT,
  shot_mime    TEXT,
  shot_b64     TEXT,
  shot_bytes   INTEGER NOT NULL DEFAULT 0,
  read_at      INTEGER,
  status           TEXT NOT NULL DEFAULT 'new',
  story_id         TEXT,
  released_version TEXT,
  decided_at       INTEGER,
  decided_by       TEXT,
  progress_at      INTEGER,
  released_at      INTEGER
);
CREATE INDEX IF NOT EXISTS god_wishes_created ON god_wishes (created_at);
CREATE INDEX IF NOT EXISTS god_wishes_status ON god_wishes (status, created_at);


-- 0.8.8: images 1..5 of a wish (image 0 stays in god_wishes.shot_*). migrations/016_wish_images.sql
CREATE TABLE IF NOT EXISTS god_wish_images (
  wish_id    TEXT NOT NULL,
  idx        INTEGER NOT NULL,
  mime       TEXT NOT NULL,
  b64        TEXT NOT NULL,
  bytes      INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (wish_id, idx)
);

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

-- NEG-40 LINE login (same as migrations/006_line_login.sql without the ALTERs).
CREATE TABLE IF NOT EXISTS player_tokens (
  token_hash  TEXT PRIMARY KEY,
  playerId    TEXT NOT NULL,
  kind        TEXT NOT NULL DEFAULT 'device',
  from_player TEXT,
  created_at  INTEGER NOT NULL,
  last_seen   INTEGER
);
CREATE INDEX IF NOT EXISTS player_tokens_player ON player_tokens (playerId);
CREATE TABLE IF NOT EXISTS player_line_links (
  line_subject  TEXT PRIMARY KEY,
  playerId      TEXT NOT NULL,
  kido_sub      TEXT,
  bound_at      INTEGER NOT NULL,
  last_login_at INTEGER
);
CREATE INDEX IF NOT EXISTS player_line_links_player ON player_line_links (playerId);
CREATE TABLE IF NOT EXISTS player_line_pending (
  ticket_hash  TEXT PRIMARY KEY,
  line_subject TEXT NOT NULL,
  kido_sub     TEXT,
  playerId     TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL
);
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
  kind         TEXT NOT NULL DEFAULT 'merge',
  ruleset      TEXT NOT NULL,
  backup_id    TEXT,
  summary_json TEXT,
  started_at   INTEGER NOT NULL,
  finished_at  INTEGER
);
CREATE INDEX IF NOT EXISTS player_merges_primary ON player_merges (primary_id);

-- 0.7.0 (migration 007): wins outside ranked runs with their score and device/input tags.
-- 0.8.6 (migration 014): client_id is nullable; unique when set, so a retried /streak/win counts once.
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
  created_at        INTEGER NOT NULL,
  client_id         TEXT
);
CREATE INDEX IF NOT EXISTS win_reports_player ON win_reports (playerId, created_at DESC);
CREATE INDEX IF NOT EXISTS win_reports_recent ON win_reports (created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS win_reports_client_id ON win_reports (client_id) WHERE client_id IS NOT NULL;

-- 0.7.1 (migration 008): share links, referral tree, session board.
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
  created_at INTEGER NOT NULL,
  room_code TEXT
);
CREATE INDEX IF NOT EXISTS shares_root ON shares (root_share_code, depth, created_at);
CREATE INDEX IF NOT EXISTS shares_player ON shares (player_id, created_at DESC);
CREATE INDEX IF NOT EXISTS shares_session ON shares (session_id);
CREATE UNIQUE INDEX IF NOT EXISTS shares_room_code ON shares (room_code);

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


-- 0.8.1 role grant audit and seed metadata. No tokens. The Worker also creates these on first use.
CREATE TABLE IF NOT EXISTS god_meta (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS god_role_audit (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         INTEGER NOT NULL,
  player_id  TEXT NOT NULL,
  from_role  TEXT NOT NULL,
  to_role    TEXT NOT NULL,
  actor_id   TEXT NOT NULL, -- playerId, 'password', or 'seed'
  via        TEXT NOT NULL, -- password | token | seed
  reason     TEXT NOT NULL  -- promote | demote | bootstrap | seed
);
CREATE INDEX IF NOT EXISTS god_role_audit_at ON god_role_audit (at DESC, id DESC);

-- 0.8.3 (migration 013): PBAC policies. 012 is reserved for books. Seed is applied by the Worker (ensurePolicyTables).
CREATE TABLE IF NOT EXISTS rbac_roles (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  builtin    INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rbac_policies (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  effect      TEXT NOT NULL,
  subjects    TEXT NOT NULL,
  actions     TEXT NOT NULL,
  conditions  TEXT NOT NULL DEFAULT 'null',
  enabled     INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  updated_by  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rbac_policy_audit (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  at          INTEGER NOT NULL,
  policy_id   TEXT NOT NULL,
  action      TEXT NOT NULL,
  actor_id    TEXT NOT NULL,
  via         TEXT NOT NULL,
  before_json TEXT,
  after_json  TEXT
);
CREATE INDEX IF NOT EXISTS rbac_policy_audit_at ON rbac_policy_audit (at DESC, id DESC);
