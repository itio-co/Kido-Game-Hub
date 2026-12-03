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

-- 0.8.8 Books library (module books 2.0.0): same text as migrations/012_books.sql.
-- Google Books volume metadata (a refreshable cache, one row per volume). No cover bytes, only the https thumbnail URL.
CREATE TABLE IF NOT EXISTS books_catalog (
  volume_id       TEXT PRIMARY KEY,                    -- Google volumeId, e.g. t8DWEAAAQBAJ
  title           TEXT NOT NULL,
  subtitle        TEXT,
  authors_json    TEXT NOT NULL DEFAULT '[]',
  published       TEXT,
  language        TEXT,
  page_count      INTEGER,
  categories_json TEXT NOT NULL DEFAULT '[]',
  isbn13          TEXT,
  cover_url       TEXT,
  maturity        TEXT NOT NULL,                       -- NOT_MATURE | MATURE (Google's own flag)
  info_link       TEXT NOT NULL,                       -- https://books.google.com/books?id=<volume_id>
  fetched_at      INTEGER NOT NULL,
  fetch_call_id   INTEGER REFERENCES books_api_calls(id),
  snapshot_sha256 TEXT NOT NULL
);

-- Every search request and every upstream Google call: rate limits, the daily quota budget, and evidence.
-- The raw query is never stored (children's typing), only its SHA-256.
CREATE TABLE IF NOT EXISTS books_api_calls (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id  TEXT REFERENCES players(playerId),
  kind       TEXT NOT NULL CHECK (kind IN ('search', 'volume')),
  upstream   INTEGER NOT NULL DEFAULT 0,               -- 1 = Google was called (counts against the project quota)
  q_sha256   TEXT,
  ip_prefix  TEXT,
  status     INTEGER NOT NULL,
  ms         INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS books_api_calls_player ON books_api_calls (player_id, created_at);
CREATE INDEX IF NOT EXISTS books_api_calls_ip ON books_api_calls (ip_prefix, created_at);
CREATE INDEX IF NOT EXISTS books_api_calls_upstream ON books_api_calls (upstream, created_at);

-- Kid-safety blocklist (volumes hidden from search and refused on add). Written by God tools later.
CREATE TABLE IF NOT EXISTS books_blocklist (
  volume_id  TEXT PRIMARY KEY,
  reason     TEXT NOT NULL,
  by_actor   TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- The player's library. id is the client-made id (works offline; ops are idempotent upserts).
CREATE TABLE IF NOT EXISTS player_books (
  id               TEXT PRIMARY KEY,
  player_id        TEXT NOT NULL REFERENCES players(playerId),
  origin_player_id TEXT NOT NULL,
  volume_id        TEXT REFERENCES books_catalog(volume_id),   -- NULL for a book typed by hand or from the old Book Mark
  manual_title     TEXT,
  manual_author    TEXT,
  status           TEXT NOT NULL CHECK (status IN ('want', 'reading', 'finished')),
  percent          INTEGER CHECK (percent IS NULL OR (percent BETWEEN 0 AND 100)),
  page             INTEGER CHECK (page IS NULL OR page >= 1),
  total_pages      INTEGER CHECK (total_pages IS NULL OR total_pages >= 1),
  source           TEXT NOT NULL CHECK (source IN ('search', 'manual', 'legacy')),
  added_at         INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  finished_at      INTEGER,
  removed_at       INTEGER,                                    -- soft delete
  merged_into      TEXT REFERENCES player_books(id),           -- LINE merge folded this row into another
  CHECK (volume_id IS NOT NULL OR manual_title IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS player_books_player ON player_books (player_id, removed_at);
CREATE UNIQUE INDEX IF NOT EXISTS player_books_one_volume ON player_books (player_id, volume_id)
  WHERE volume_id IS NOT NULL AND removed_at IS NULL;

-- NES-native shelves ("collections") the child makes, e.g. "การ์ตูน" or "ของขวัญวันเกิด".
CREATE TABLE IF NOT EXISTS book_collections (
  id               TEXT PRIMARY KEY,
  player_id        TEXT NOT NULL REFERENCES players(playerId),
  origin_player_id TEXT NOT NULL,
  name             TEXT NOT NULL,
  preset           TEXT,                                       -- old Book Mark category key (fiction, comics, ...)
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  removed_at       INTEGER
);
CREATE INDEX IF NOT EXISTS book_collections_player ON book_collections (player_id, removed_at);

-- Which book is on which shelf (current state; the history is in player_book_events).
CREATE TABLE IF NOT EXISTS book_collection_items (
  collection_id  TEXT NOT NULL REFERENCES book_collections(id),
  player_book_id TEXT NOT NULL REFERENCES player_books(id),
  added_at       INTEGER NOT NULL,
  removed_at     INTEGER,
  PRIMARY KEY (collection_id, player_book_id)
);
CREATE INDEX IF NOT EXISTS book_collection_items_book ON book_collection_items (player_book_id);

-- Append-only reading log: the evidence later reading badges point at.
CREATE TABLE IF NOT EXISTS player_book_events (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id        TEXT NOT NULL REFERENCES players(playerId),
  origin_player_id TEXT NOT NULL,
  player_book_id   TEXT REFERENCES player_books(id),
  collection_id    TEXT REFERENCES book_collections(id),
  kind             TEXT NOT NULL CHECK (kind IN ('added', 'status', 'progress', 'edited', 'removed', 'restored',
                     'collection_created', 'collection_renamed', 'collection_removed', 'shelved', 'unshelved', 'merged')),
  from_json        TEXT,
  to_json          TEXT NOT NULL,
  source           TEXT NOT NULL CHECK (source IN ('client', 'legacy', 'merge')),
  client_op_id     TEXT,
  created_at       INTEGER NOT NULL,
  CHECK (player_book_id IS NOT NULL OR collection_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS player_book_events_op ON player_book_events (origin_player_id, client_op_id, kind, player_book_id, collection_id)
  WHERE client_op_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS player_book_events_book ON player_book_events (player_book_id, id);
CREATE INDEX IF NOT EXISTS player_book_events_player ON player_book_events (player_id, id);

CREATE TRIGGER IF NOT EXISTS player_book_events_no_delete BEFORE DELETE ON player_book_events
BEGIN SELECT RAISE(ABORT, 'player_book_events is append-only'); END;
CREATE TRIGGER IF NOT EXISTS player_book_events_no_update BEFORE UPDATE ON player_book_events
WHEN NEW.id IS NOT OLD.id OR NEW.origin_player_id IS NOT OLD.origin_player_id OR NEW.player_book_id IS NOT OLD.player_book_id
  OR NEW.collection_id IS NOT OLD.collection_id OR NEW.kind IS NOT OLD.kind OR NEW.from_json IS NOT OLD.from_json
  OR NEW.to_json IS NOT OLD.to_json OR NEW.source IS NOT OLD.source OR NEW.client_op_id IS NOT OLD.client_op_id
  OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'player_book_events is append-only (only player_id may move on a LINE merge)'); END;
