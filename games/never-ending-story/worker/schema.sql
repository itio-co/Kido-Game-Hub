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
  share_hide_name INTEGER NOT NULL DEFAULT 0,     -- 0.7.1 hide nickname on share links
  referred_by_player_id   TEXT,                   -- 0.10.0 (migration 022): the inviter, for a future Referrals Program
  referred_by_invite_code TEXT,
  referred_at             INTEGER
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
  assisted_inputs    INTEGER,
  -- 0.8.7 (migration 015b): evidence runs are voided, never deleted
  voided_at          INTEGER,
  voided_audit_id    INTEGER REFERENCES gam_audit(id)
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
  wish_title   TEXT,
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
  released_at      INTEGER,
  wish_no          INTEGER
);
CREATE INDEX IF NOT EXISTS god_wishes_created ON god_wishes (created_at);
CREATE INDEX IF NOT EXISTS god_wishes_status ON god_wishes (status, created_at);
-- nes-wish-running-number: short stable running number per wish. migrations/028_wish_number.sql (the Worker also adds it on first use).
-- Existing databases get the column from the migration or the Worker; a fresh database is created with it here.
CREATE UNIQUE INDEX IF NOT EXISTS god_wishes_wish_no ON god_wishes (wish_no);
CREATE TABLE IF NOT EXISTS god_wish_seq (
  id      INTEGER PRIMARY KEY CHECK (id = 1),
  last_no INTEGER NOT NULL
);


-- 0.8.7: images 1..5 of a wish (image 0 stays in god_wishes.shot_*). migrations/016_wish_images.sql
CREATE TABLE IF NOT EXISTS god_wish_images (
  wish_id    TEXT NOT NULL,
  idx        INTEGER NOT NULL,
  mime       TEXT NOT NULL,
  b64        TEXT NOT NULL,
  bytes      INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (wish_id, idx)
);

-- Wish #16: the thread on a wish (messages + emoji reactions). migrations/036_wish_chat.sql; the Worker also creates these on first use.
CREATE TABLE IF NOT EXISTS god_wish_messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  wish_id     TEXT NOT NULL,
  author_key  TEXT NOT NULL,                       -- 'password' | '<role>:<playerId>' (never returned)
  author_name TEXT NOT NULL DEFAULT '',            -- nickname at post time
  author_side TEXT NOT NULL DEFAULT 'author',      -- 'author' (the wish author) | 'god' (a wish moderator)
  body        TEXT NOT NULL,                       -- plain text, up to 1000 characters
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS god_wish_messages_wish ON god_wish_messages (wish_id, id);

CREATE TABLE IF NOT EXISTS god_wish_reactions (
  message_id INTEGER NOT NULL,
  wish_id    TEXT NOT NULL,
  actor_key  TEXT NOT NULL,
  emoji      TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, actor_key, emoji)
);
CREATE INDEX IF NOT EXISTS god_wish_reactions_wish ON god_wish_reactions (wish_id);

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
  last_login_at INTEGER,
  picture_url   TEXT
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
  finished_at  INTEGER,
  actor_player_id TEXT,   -- 023: the admin who ran a kind='admin' merge
  reason       TEXT       -- 023
);
CREATE INDEX IF NOT EXISTS player_merges_primary ON player_merges (primary_id);
-- 0.10.0 (migration 023): admin merge lookups and the duplicates list.
CREATE INDEX IF NOT EXISTS player_merges_source ON player_merges (source_id);
CREATE INDEX IF NOT EXISTS player_line_pending_player ON player_line_pending (playerId);
CREATE INDEX IF NOT EXISTS player_line_links_kido ON player_line_links (kido_sub);

-- 0.11.0 (migration 026_line_signup_pending): pending LINE signup while the player enters a display name.
CREATE TABLE IF NOT EXISTS line_signup_pending (
  ticket_hash     TEXT PRIMARY KEY,
  line_subject    TEXT NOT NULL,
  kido_sub        TEXT NOT NULL,
  suggested_name  TEXT NOT NULL DEFAULT '',
  created_at      INTEGER NOT NULL,
  expires_at      INTEGER NOT NULL
);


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

-- 0.8.7 gamification evidence (same as migrations/015a_gam_evidence.sql).

-- 1. Exact definition JSON that awarded anything (achievements, rules, coin amounts).
CREATE TABLE IF NOT EXISTS gam_definitions (
  def_version    TEXT PRIMARY KEY,               -- gamification module version, e.g. '1.0.0'
  sha256         TEXT NOT NULL,                  -- hash of json_text
  json_text      TEXT NOT NULL,
  published_at   INTEGER NOT NULL
);

-- 2. Every God / system-account / maintenance action. target_player_id has NO FK so the audit survives an erase.
CREATE TABLE IF NOT EXISTS gam_audit (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_player_id  TEXT,                         -- god/super_god player, NULL for password session or system
  actor_via        TEXT NOT NULL CHECK (actor_via IN ('password','role','system-account','server')),
  actor_label      TEXT NOT NULL,                -- e.g. 'super_god:<short id>' or 'nes-bot'; never a token
  action           TEXT NOT NULL,                -- grant-badge | revoke-badge | adjust-coins | reverse-completion | void-run | erase-player | merge | backfill | reward-* 
  target_player_id TEXT,
  reason           TEXT NOT NULL CHECK (length(reason) BETWEEN 3 AND 500),
  before_json      TEXT,                         -- state of affected rows before (ids + values)
  after_json       TEXT,                         -- ids of rows this action inserted
  merge_id         TEXT REFERENCES player_merges(id),   -- set when action='merge'
  request_id       TEXT,                         -- cf-ray, joins to Worker logs
  created_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS gam_audit_target ON gam_audit (target_player_id, created_at);
CREATE INDEX IF NOT EXISTS gam_audit_action ON gam_audit (action, created_at);

-- 3. One immutable row per streak day.
CREATE TABLE IF NOT EXISTS streak_days (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id          TEXT NOT NULL REFERENCES players(playerId),
  origin_player_id   TEXT NOT NULL,
  day_bkk            TEXT NOT NULL,              -- Bangkok YYYY-MM-DD
  kind               TEXT NOT NULL CHECK (kind IN ('win','saved')),
  run_start_day      TEXT NOT NULL,              -- first day of this streak run
  position           INTEGER NOT NULL CHECK (position >= 1),   -- streak count on this day
  run_session_id     TEXT REFERENCES runs(sessionId),          -- ranked win that counted the day
  win_report_id      INTEGER REFERENCES win_reports(id),       -- or non-ranked win
  settled_by_day_id  INTEGER REFERENCES streak_days(id),       -- saved day: the win day that settled it
  battery_after      INTEGER,
  source             TEXT NOT NULL DEFAULT 'live' CHECK (source IN ('live','backfill')),
  created_at         INTEGER NOT NULL,
  UNIQUE (origin_player_id, day_bkk),
  CHECK ((kind = 'win'   AND (run_session_id IS NOT NULL) + (win_report_id IS NOT NULL) = 1 AND settled_by_day_id IS NULL)
      OR (kind = 'saved' AND run_session_id IS NULL AND win_report_id IS NULL)
      OR source = 'backfill')                  -- backfilled days may lack a source row; their gam_event keeps the snapshot
);
CREATE INDEX IF NOT EXISTS streak_days_player ON streak_days (player_id, day_bkk);
CREATE INDEX IF NOT EXISTS streak_days_run    ON streak_days (origin_player_id, run_start_day, position);
CREATE INDEX IF NOT EXISTS streak_days_by_run_session ON streak_days (run_session_id);
CREATE INDEX IF NOT EXISTS streak_days_by_win ON streak_days (win_report_id);

-- 4. Normalized evidence events. Exactly one typed source per row.
CREATE TABLE IF NOT EXISTS gam_events (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id            TEXT NOT NULL REFERENCES players(playerId),
  origin_player_id     TEXT NOT NULL,
  type                 TEXT NOT NULL,            -- run.verified | win.reported | streak.day | event.completed | share.converted | challenge.won | god.action | backfill
  idem_key             TEXT NOT NULL UNIQUE,     -- e.g. 'streak.day:<streak_days.id>', 'run.verified:<sessionId>'
  run_session_id       TEXT    REFERENCES runs(sessionId),
  win_report_id        INTEGER REFERENCES win_reports(id),
  streak_day_id        INTEGER REFERENCES streak_days(id),
  share_conversion_id  INTEGER REFERENCES share_conversions(id),
  pe_player_id         TEXT,
  pe_event_id          TEXT,
  audit_id             INTEGER REFERENCES gam_audit(id),
  payload_json         TEXT NOT NULL,            -- frozen snapshot of the source row(s) at event time (no tokens)
  payload_sha256       TEXT NOT NULL,
  def_version          TEXT NOT NULL REFERENCES gam_definitions(def_version),
  app_version          TEXT NOT NULL,
  actor                TEXT NOT NULL,            -- 'server' | 'god:<audit id>' | 'backfill'
  created_at           INTEGER NOT NULL,
  FOREIGN KEY (pe_player_id, pe_event_id) REFERENCES player_events(playerId, eventId),
  CHECK ( (run_session_id IS NOT NULL) + (win_report_id IS NOT NULL) + (streak_day_id IS NOT NULL)
        + (share_conversion_id IS NOT NULL) + (pe_event_id IS NOT NULL) + (audit_id IS NOT NULL) = 1
        OR type = 'backfill')
);
CREATE INDEX IF NOT EXISTS gam_events_player  ON gam_events (player_id, created_at);
CREATE INDEX IF NOT EXISTS gam_events_run     ON gam_events (run_session_id);
CREATE INDEX IF NOT EXISTS gam_events_win     ON gam_events (win_report_id);
CREATE INDEX IF NOT EXISTS gam_events_streak  ON gam_events (streak_day_id);
CREATE INDEX IF NOT EXISTS gam_events_share   ON gam_events (share_conversion_id);
CREATE INDEX IF NOT EXISTS gam_events_pe      ON gam_events (pe_player_id, pe_event_id);
CREATE INDEX IF NOT EXISTS gam_events_audit   ON gam_events (audit_id);

-- 5/6. Counter evidence + cache.
CREATE TABLE IF NOT EXISTS counter_deltas (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id    TEXT NOT NULL REFERENCES players(playerId),
  counter      TEXT NOT NULL,                    -- wins.total | wins.piano | streak.blocks | ...
  delta        INTEGER NOT NULL,
  value_after  INTEGER NOT NULL,
  event_id     INTEGER NOT NULL REFERENCES gam_events(id),
  created_at   INTEGER NOT NULL,
  UNIQUE (event_id, counter)
);
CREATE INDEX IF NOT EXISTS counter_deltas_player ON counter_deltas (player_id, counter, id);
CREATE TABLE IF NOT EXISTS player_counters (
  player_id      TEXT NOT NULL REFERENCES players(playerId),
  counter        TEXT NOT NULL,
  value          INTEGER NOT NULL DEFAULT 0,
  last_delta_id  INTEGER REFERENCES counter_deltas(id),
  updated_at     INTEGER NOT NULL,
  PRIMARY KEY (player_id, counter)
);

-- 7/8/9. Achievement completions, their proof, and reversals.
CREATE TABLE IF NOT EXISTS player_achievements (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id         TEXT NOT NULL REFERENCES players(playerId),
  origin_player_id  TEXT NOT NULL,
  achievement_id    TEXT NOT NULL,               -- 'streak-7-row'
  tier              INTEGER NOT NULL DEFAULT 1,
  period_key        TEXT NOT NULL DEFAULT '',    -- '2026-12-01#1' for streak blocks; '' for once-only
  period_start      TEXT,                        -- Bangkok day
  period_end        TEXT,
  def_version       TEXT NOT NULL REFERENCES gam_definitions(def_version),
  trigger_event_id  INTEGER NOT NULL REFERENCES gam_events(id),   -- the event that completed it (7th day)
  audit_id          INTEGER REFERENCES gam_audit(id),             -- set for God/backfill completions
  completed_at      INTEGER NOT NULL,
  scope_key         TEXT NOT NULL DEFAULT '',                     -- 0.9.3 (migration 020): e.g. a game id for scoped kinds
  exclusive         INTEGER NOT NULL DEFAULT 0,                   -- 1: unique-winner grant, one holder per (achievement, scope key, window)
  UNIQUE (origin_player_id, achievement_id, tier, period_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS player_achievements_exclusive
  ON player_achievements (achievement_id, tier, scope_key, period_key) WHERE exclusive = 1;
CREATE INDEX IF NOT EXISTS player_achievements_player ON player_achievements (player_id, achievement_id, completed_at);
CREATE INDEX IF NOT EXISTS player_achievements_trigger ON player_achievements (trigger_event_id);

CREATE TABLE IF NOT EXISTS achievement_evidence (
  completion_id  INTEGER NOT NULL REFERENCES player_achievements(id),
  event_id       INTEGER NOT NULL REFERENCES gam_events(id),
  ordinal        INTEGER NOT NULL,               -- 1..7 for the streak block
  role           TEXT NOT NULL DEFAULT 'proof',  -- proof | trigger
  PRIMARY KEY (completion_id, event_id),
  UNIQUE (completion_id, ordinal)
);
CREATE INDEX IF NOT EXISTS achievement_evidence_event ON achievement_evidence (event_id);   -- reverse lookup: which awards used this event

CREATE TABLE IF NOT EXISTS achievement_reversals (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  completion_id  INTEGER NOT NULL UNIQUE REFERENCES player_achievements(id),
  audit_id       INTEGER NOT NULL REFERENCES gam_audit(id),
  created_at     INTEGER NOT NULL
);

-- 10. Badges: append-only grant / revoke.
CREATE TABLE IF NOT EXISTS player_badges (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id      TEXT NOT NULL REFERENCES players(playerId),
  badge_id       TEXT NOT NULL,
  action         TEXT NOT NULL CHECK (action IN ('grant','revoke')),
  completion_id  INTEGER REFERENCES player_achievements(id),
  audit_id       INTEGER REFERENCES gam_audit(id),
  reverses_id    INTEGER UNIQUE REFERENCES player_badges(id),
  created_at     INTEGER NOT NULL,
  CHECK ((action = 'grant'  AND reverses_id IS NULL AND (completion_id IS NOT NULL OR audit_id IS NOT NULL))
      OR (action = 'revoke' AND reverses_id IS NOT NULL AND audit_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS player_badges_once ON player_badges (completion_id) WHERE action = 'grant' AND completion_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS player_badges_player ON player_badges (player_id, badge_id);
CREATE INDEX IF NOT EXISTS player_badges_audit  ON player_badges (audit_id);

-- 13/14. Rewards (0.10.0) are declared before the ledger because the ledger references redemptions.
CREATE TABLE IF NOT EXISTS rewards (
  id                TEXT PRIMARY KEY,
  kind              TEXT NOT NULL CHECK (kind IN ('item','decor','theme','sticker','physical')),
  item_slug         TEXT,
  currency          TEXT NOT NULL,               -- e.g. 'streak-coin'
  cost              INTEGER NOT NULL CHECK (cost > 0),
  stock             INTEGER,
  per_player_limit  INTEGER,
  active            INTEGER NOT NULL DEFAULT 0,
  title_th          TEXT NOT NULL,
  title_en          TEXT,
  created_audit_id  INTEGER NOT NULL REFERENCES gam_audit(id),
  created_at        INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS reward_redemptions (
  id          TEXT PRIMARY KEY,
  player_id   TEXT NOT NULL REFERENCES players(playerId),
  reward_id   TEXT NOT NULL REFERENCES rewards(id),
  currency    TEXT NOT NULL,
  cost        INTEGER NOT NULL,
  reward_snapshot_json TEXT NOT NULL,            -- reward row as it was at redemption time
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS reward_redemptions_player ON reward_redemptions (player_id, created_at);
CREATE INDEX IF NOT EXISTS reward_redemptions_reward ON reward_redemptions (reward_id);
CREATE TABLE IF NOT EXISTS redemption_status_log (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  redemption_id  TEXT NOT NULL REFERENCES reward_redemptions(id),
  status         TEXT NOT NULL CHECK (status IN ('requested','granted','fulfilled','cancelled')),
  audit_id       INTEGER REFERENCES gam_audit(id),
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS redemption_status_by_redemption ON redemption_status_log (redemption_id, id);

-- 11/12. Coin ledger (append-only) and wallet cache.
CREATE TABLE IF NOT EXISTS coin_ledger (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id         TEXT NOT NULL REFERENCES players(playerId),
  origin_player_id  TEXT NOT NULL,
  currency          TEXT NOT NULL,               -- item slug of the stackable coin: 'streak-coin'
  delta             INTEGER NOT NULL CHECK (delta <> 0),
  kind              TEXT NOT NULL CHECK (kind IN ('earn','spend','adjust','reverse')),
  completion_id     INTEGER REFERENCES player_achievements(id),
  event_id          INTEGER REFERENCES gam_events(id),           -- small per-win earnings without an achievement
  redemption_id     TEXT    REFERENCES reward_redemptions(id),
  audit_id          INTEGER REFERENCES gam_audit(id),
  reverses_id       INTEGER UNIQUE REFERENCES coin_ledger(id),
  balance_after     INTEGER NOT NULL CHECK (balance_after >= 0),
  idem_key          TEXT NOT NULL UNIQUE,        -- 'earn:completion:<id>' | 'spend:redemption:<id>' | 'reverse:<ledger id>' | 'adjust:audit:<id>'
  created_at        INTEGER NOT NULL,
  CHECK ((kind = 'earn'    AND delta > 0 AND (completion_id IS NOT NULL) + (event_id IS NOT NULL) = 1)
      OR (kind = 'spend'   AND delta < 0 AND redemption_id IS NOT NULL)
      OR (kind = 'adjust'  AND audit_id IS NOT NULL)
      OR (kind = 'reverse' AND reverses_id IS NOT NULL AND (audit_id IS NOT NULL OR redemption_id IS NOT NULL)))
);
CREATE UNIQUE INDEX IF NOT EXISTS coin_ledger_earn_once ON coin_ledger (completion_id, currency) WHERE kind = 'earn' AND completion_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS coin_ledger_player     ON coin_ledger (player_id, currency, id);
CREATE INDEX IF NOT EXISTS coin_ledger_completion ON coin_ledger (completion_id);
CREATE INDEX IF NOT EXISTS coin_ledger_event      ON coin_ledger (event_id);
CREATE INDEX IF NOT EXISTS coin_ledger_redemption ON coin_ledger (redemption_id);
CREATE INDEX IF NOT EXISTS coin_ledger_audit      ON coin_ledger (audit_id);

CREATE TABLE IF NOT EXISTS player_wallet (
  player_id       TEXT NOT NULL REFERENCES players(playerId),
  currency        TEXT NOT NULL,
  balance         INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  last_ledger_id  INTEGER REFERENCES coin_ledger(id),
  updated_at      INTEGER NOT NULL,
  PRIMARY KEY (player_id, currency)
);

-- Append-only guards (SCHEMA.md §4). Evidence rows are never edited or removed.
-- Allowed: a LINE merge moving player_id (player_merges must hold source->primary first),
-- and a God erase (gam_audit must hold an 'erase-player' row for that player first).
CREATE TRIGGER IF NOT EXISTS streak_days_frozen BEFORE UPDATE OF id, origin_player_id, day_bkk, kind, run_start_day, position, run_session_id, win_report_id, settled_by_day_id, battery_after, source, created_at ON streak_days
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS streak_days_merge_only BEFORE UPDATE OF player_id ON streak_days
WHEN NOT EXISTS (SELECT 1 FROM player_merges m WHERE m.source_id = OLD.player_id AND m.primary_id = NEW.player_id)
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS streak_days_no_delete BEFORE DELETE ON streak_days
WHEN NOT EXISTS (SELECT 1 FROM gam_audit a WHERE a.action = 'erase-player' AND a.target_player_id = OLD.player_id)
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS gam_events_frozen BEFORE UPDATE OF id, origin_player_id, type, idem_key, run_session_id, win_report_id, streak_day_id, share_conversion_id, pe_player_id, pe_event_id, audit_id, payload_json, payload_sha256, def_version, app_version, actor, created_at ON gam_events
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS gam_events_merge_only BEFORE UPDATE OF player_id ON gam_events
WHEN NOT EXISTS (SELECT 1 FROM player_merges m WHERE m.source_id = OLD.player_id AND m.primary_id = NEW.player_id)
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS gam_events_no_delete BEFORE DELETE ON gam_events
WHEN NOT EXISTS (SELECT 1 FROM gam_audit a WHERE a.action = 'erase-player' AND a.target_player_id = OLD.player_id)
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS counter_deltas_frozen BEFORE UPDATE OF id, counter, delta, value_after, event_id, created_at ON counter_deltas
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS counter_deltas_merge_only BEFORE UPDATE OF player_id ON counter_deltas
WHEN NOT EXISTS (SELECT 1 FROM player_merges m WHERE m.source_id = OLD.player_id AND m.primary_id = NEW.player_id)
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS counter_deltas_no_delete BEFORE DELETE ON counter_deltas
WHEN NOT EXISTS (SELECT 1 FROM gam_audit a WHERE a.action = 'erase-player' AND a.target_player_id = OLD.player_id)
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS player_achievements_frozen BEFORE UPDATE OF id, origin_player_id, achievement_id, tier, period_key, period_start, period_end, def_version, trigger_event_id, audit_id, completed_at ON player_achievements
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS player_achievements_merge_only BEFORE UPDATE OF player_id ON player_achievements
WHEN NOT EXISTS (SELECT 1 FROM player_merges m WHERE m.source_id = OLD.player_id AND m.primary_id = NEW.player_id)
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS player_achievements_no_delete BEFORE DELETE ON player_achievements
WHEN NOT EXISTS (SELECT 1 FROM gam_audit a WHERE a.action = 'erase-player' AND a.target_player_id = OLD.player_id)
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS player_badges_frozen BEFORE UPDATE OF id, badge_id, action, completion_id, audit_id, reverses_id, created_at ON player_badges
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS player_badges_merge_only BEFORE UPDATE OF player_id ON player_badges
WHEN NOT EXISTS (SELECT 1 FROM player_merges m WHERE m.source_id = OLD.player_id AND m.primary_id = NEW.player_id)
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS player_badges_no_delete BEFORE DELETE ON player_badges
WHEN NOT EXISTS (SELECT 1 FROM gam_audit a WHERE a.action = 'erase-player' AND a.target_player_id = OLD.player_id)
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS coin_ledger_frozen BEFORE UPDATE OF id, origin_player_id, currency, delta, kind, completion_id, event_id, redemption_id, audit_id, reverses_id, balance_after, idem_key, created_at ON coin_ledger
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS coin_ledger_merge_only BEFORE UPDATE OF player_id ON coin_ledger
WHEN NOT EXISTS (SELECT 1 FROM player_merges m WHERE m.source_id = OLD.player_id AND m.primary_id = NEW.player_id)
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS coin_ledger_no_delete BEFORE DELETE ON coin_ledger
WHEN NOT EXISTS (SELECT 1 FROM gam_audit a WHERE a.action = 'erase-player' AND a.target_player_id = OLD.player_id)
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS reward_redemptions_frozen BEFORE UPDATE OF id, reward_id, currency, cost, reward_snapshot_json, created_at ON reward_redemptions
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS reward_redemptions_merge_only BEFORE UPDATE OF player_id ON reward_redemptions
WHEN NOT EXISTS (SELECT 1 FROM player_merges m WHERE m.source_id = OLD.player_id AND m.primary_id = NEW.player_id)
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS reward_redemptions_no_delete BEFORE DELETE ON reward_redemptions
WHEN NOT EXISTS (SELECT 1 FROM gam_audit a WHERE a.action = 'erase-player' AND a.target_player_id = OLD.player_id)
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS achievement_evidence_frozen BEFORE UPDATE ON achievement_evidence
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS achievement_evidence_no_delete BEFORE DELETE ON achievement_evidence
WHEN NOT EXISTS (SELECT 1 FROM gam_audit a WHERE a.action = 'erase-player' AND a.target_player_id = (SELECT player_id FROM player_achievements WHERE id = OLD.completion_id))
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS achievement_reversals_frozen BEFORE UPDATE ON achievement_reversals
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS achievement_reversals_no_delete BEFORE DELETE ON achievement_reversals
WHEN NOT EXISTS (SELECT 1 FROM gam_audit a WHERE a.action = 'erase-player' AND a.target_player_id = (SELECT player_id FROM player_achievements WHERE id = OLD.completion_id))
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS redemption_status_log_frozen BEFORE UPDATE ON redemption_status_log
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS redemption_status_log_no_delete BEFORE DELETE ON redemption_status_log
WHEN NOT EXISTS (SELECT 1 FROM gam_audit a WHERE a.action = 'erase-player' AND a.target_player_id = (SELECT player_id FROM reward_redemptions WHERE id = OLD.redemption_id))
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS gam_definitions_frozen BEFORE UPDATE ON gam_definitions
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS gam_definitions_no_delete BEFORE DELETE ON gam_definitions
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS gam_audit_frozen BEFORE UPDATE ON gam_audit
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;
CREATE TRIGGER IF NOT EXISTS gam_audit_no_delete BEFORE DELETE ON gam_audit
BEGIN SELECT RAISE(ABORT, 'evidence is append-only'); END;

-- 0.8.7 Books library (module books 2.0.0): same text as migrations/012_books.sql.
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

-- 0.9.0 gdp module: Game Design Proposals. migrations/017_gdp.sql; the Worker also creates these (src/modules/gdp/store.ts).
CREATE TABLE IF NOT EXISTS gdp_proposals (
  id                   TEXT PRIMARY KEY,           -- GAME-0001 | EVENT-0001 | FEATURE-0001 (prefix + PR number in that repo; nes-pbac)
  title                TEXT NOT NULL,
  status               TEXT NOT NULL DEFAULT 'proposed', -- proposed | accepted | rejected | implemented | superseded
  type                 TEXT NOT NULL DEFAULT '',   -- minigame | event | episode | mode | system (optional)
  kind                 TEXT NOT NULL DEFAULT 'game', -- game | event | feature: from the id prefix, the PBAC resource kind
  legacy_id            TEXT,                       -- GDP-NNNN before the repo split, still accepted by every lookup
  superseded_by        TEXT,                       -- GDP id when status = superseded
  modules_json         TEXT NOT NULL DEFAULT '[]', -- related module ids
  gdd_modules_json     TEXT NOT NULL DEFAULT '[]', -- module GDDs an accepted proposal changes
  source_wish_ids_json TEXT NOT NULL DEFAULT '[]', -- wish ids this GDP came from (ids only)
  target_version       TEXT,
  author               TEXT NOT NULL DEFAULT '',
  body                 TEXT NOT NULL DEFAULT '',   -- Thai markdown
  created_at           INTEGER NOT NULL,
  updated_at           INTEGER NOT NULL,
  created_by           TEXT NOT NULL,              -- 'seed' | 'password' | '<role>:<playerId>' (never returned whole)
  updated_by           TEXT NOT NULL,
  seed_rev             INTEGER                     -- set while the row still mirrors the nes-gdp seed; NULL after an edit in God
);
CREATE INDEX IF NOT EXISTS gdp_proposals_status ON gdp_proposals (status, id);
CREATE INDEX IF NOT EXISTS gdp_proposals_kind ON gdp_proposals (kind, id);
CREATE INDEX IF NOT EXISTS gdp_proposals_legacy ON gdp_proposals (legacy_id);
CREATE TABLE IF NOT EXISTS gdp_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  gdp_id      TEXT NOT NULL,
  at          INTEGER NOT NULL,
  actor       TEXT NOT NULL,
  action      TEXT NOT NULL,                       -- seed | create | edit | status
  from_status TEXT,
  to_status   TEXT,
  note        TEXT
);
CREATE INDEX IF NOT EXISTS gdp_events_gdp ON gdp_events (gdp_id, at, id);
-- Comment thread under each GDP (gdp:read to view, gdp:comment to post / delete your own, gdp:write deletes any).
CREATE TABLE IF NOT EXISTS gdp_comments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  gdp_id      TEXT NOT NULL,
  author_id   TEXT NOT NULL,                       -- 'password' | '<role>:<playerId>' (never returned)
  author_name TEXT NOT NULL DEFAULT '',            -- nickname at post time
  body        TEXT NOT NULL,                       -- markdown, up to 4000 characters
  created_at  INTEGER NOT NULL,
  deleted_at  INTEGER,                             -- soft delete
  deleted_by  TEXT
);
CREATE INDEX IF NOT EXISTS gdp_comments_gdp ON gdp_comments (gdp_id, created_at, id);

-- 0.9.3 achievements (same as migrations/020_achievements.sql): data-driven definitions, seeded below.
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
  metric_key     TEXT,                            -- 021: the metric this tier is a condition on (src/modules/gamification/metrics.ts)
  operator       TEXT NOT NULL DEFAULT '>=' CHECK (operator IN ('>=')),
  tier           INTEGER NOT NULL DEFAULT 1 CHECK (tier >= 1),   -- ordinal within the metric, unique per metric
  created_by     TEXT,                            -- 021: admin actor label; NULL for seeded rows
  updated_by     TEXT,
  CHECK ((reward_type IS NULL AND reward_amount IS NULL) OR (reward_type IS NOT NULL AND reward_amount IS NOT NULL AND reward_amount >= 1)),
  CHECK (unique_winner = 0 OR scope = 'global')
);
CREATE UNIQUE INDEX IF NOT EXISTS achievement_defs_metric_tier ON achievement_defs (metric_key, tier);
INSERT OR IGNORE INTO achievement_defs ("key", kind, metric_key, tier, threshold, scope, scope_key, period, repeatable, unique_winner, reward_type, reward_amount, active, sort, created_at, updated_at)
SELECT v.*, CAST(strftime('%s','now') AS INTEGER) * 1000, CAST(strftime('%s','now') AS INTEGER) * 1000 FROM (VALUES
  ('streak-7-row', 'streak_days', 'streak_in_a_row', 1, 7, 'player', NULL, 'none', 1, 0, 'streak_coin', 1, 1, 10),
  ('streak-14-row', 'streak_days', 'streak_in_a_row', 2, 14, 'player', NULL, 'none', 1, 0, NULL, NULL, 1, 20),
  ('streak-30-row', 'streak_days', 'streak_in_a_row', 3, 30, 'player', NULL, 'none', 1, 0, NULL, NULL, 1, 30),
  ('streak-60-row', 'streak_days', 'streak_in_a_row', 4, 60, 'player', NULL, 'none', 1, 0, NULL, NULL, 1, 40),
  ('streak-90-row', 'streak_days', 'streak_in_a_row', 5, 90, 'player', NULL, 'none', 1, 0, NULL, NULL, 1, 50)
) AS v;

-- 1.2.0 metrics (same as migrations/021_achievement_admin.sql): one number per player and metric; features only update these.
CREATE TABLE IF NOT EXISTS player_metrics (
  player_id   TEXT NOT NULL,
  metric_key  TEXT NOT NULL,
  value       INTEGER NOT NULL DEFAULT 0 CHECK (value >= 0),
  run_key     TEXT NOT NULL DEFAULT '',
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (player_id, metric_key)
);
CREATE INDEX IF NOT EXISTS player_metrics_metric ON player_metrics (metric_key, value DESC);

-- 0.10.0 Open Beta invites + waiting list (module `invite`, migrations/022_beta_invite.sql). The Worker also creates these on first use.
CREATE TABLE IF NOT EXISTS invite_codes (
  code TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'player', owner_player_id TEXT, max_uses INTEGER, uses INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER, revoked_at INTEGER, auto_approve INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', created_by TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS invite_codes_owner ON invite_codes (owner_player_id, kind);
CREATE TABLE IF NOT EXISTS invite_requests (
  id TEXT PRIMARY KEY, player_id TEXT NOT NULL UNIQUE, nickname TEXT NOT NULL DEFAULT '', code TEXT NOT NULL, referrer_player_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending', ticket_hash TEXT NOT NULL, ip_hash TEXT, created_at INTEGER NOT NULL,
  decided_at INTEGER, decided_by TEXT, decision_note TEXT NOT NULL DEFAULT '', registered_at INTEGER
);
CREATE INDEX IF NOT EXISTS invite_requests_status ON invite_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS invite_requests_referrer ON invite_requests (referrer_player_id, status);
CREATE TABLE IF NOT EXISTS invite_attempts (key TEXT NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS invite_attempts_key ON invite_attempts (key, kind, at);

-- 0.10.1 nes-pbac (same as migrations/024_pbac.sql step 3): PBAC groups, GitHub account links, team-sync log.
CREATE TABLE IF NOT EXISTS rbac_groups (
  id               TEXT PRIMARY KEY,
  domain           TEXT NOT NULL,
  level            TEXT NOT NULL,
  repo             TEXT NOT NULL,
  github_team_slug TEXT NOT NULL,
  created_at       INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS player_groups (
  player_id  TEXT NOT NULL,
  group_id   TEXT NOT NULL,
  scope      TEXT NOT NULL DEFAULT '',
  granted_by TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, group_id, scope)
);
CREATE INDEX IF NOT EXISTS player_groups_group ON player_groups (group_id);
CREATE TABLE IF NOT EXISTS rbac_group_audit (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  at        INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  group_id  TEXT NOT NULL,
  scope     TEXT NOT NULL DEFAULT '',
  action    TEXT NOT NULL,
  actor_id  TEXT NOT NULL,
  via       TEXT NOT NULL,
  reason    TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS rbac_group_audit_at ON rbac_group_audit (at DESC, id DESC);
CREATE TABLE IF NOT EXISTS player_github_links (
  player_id        TEXT PRIMARY KEY,
  github_user_id   INTEGER NOT NULL UNIQUE,
  login            TEXT NOT NULL,
  linked_at        INTEGER NOT NULL,
  last_verified_at INTEGER
);
CREATE TABLE IF NOT EXISTS github_link_pending (
  state_hash TEXT PRIMARY KEY,
  player_id  TEXT NOT NULL,
  verifier   TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS github_link_pending_player ON github_link_pending (player_id);
CREATE TABLE IF NOT EXISTS github_sync_log (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     INTEGER NOT NULL,
  team   TEXT NOT NULL,
  login  TEXT NOT NULL,
  action TEXT NOT NULL,
  ok     INTEGER NOT NULL,
  note   TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS github_sync_log_at ON github_sync_log (at DESC, id DESC);
INSERT OR IGNORE INTO rbac_groups (id, domain, level, repo, github_team_slug, created_at) VALUES ('game:read', 'game', 'read', 'itio-co/nes-gdp-game', 'game-read', CAST(strftime('%s','now') AS INTEGER) * 1000);
INSERT OR IGNORE INTO rbac_groups (id, domain, level, repo, github_team_slug, created_at) VALUES ('game:write', 'game', 'write', 'itio-co/nes-gdp-game', 'game-write', CAST(strftime('%s','now') AS INTEGER) * 1000);
INSERT OR IGNORE INTO rbac_groups (id, domain, level, repo, github_team_slug, created_at) VALUES ('game:admin', 'game', 'admin', 'itio-co/nes-gdp-game', 'game-admin', CAST(strftime('%s','now') AS INTEGER) * 1000);
INSERT OR IGNORE INTO rbac_groups (id, domain, level, repo, github_team_slug, created_at) VALUES ('event:read', 'event', 'read', 'itio-co/nes-gdp-event', 'event-read', CAST(strftime('%s','now') AS INTEGER) * 1000);
INSERT OR IGNORE INTO rbac_groups (id, domain, level, repo, github_team_slug, created_at) VALUES ('event:write', 'event', 'write', 'itio-co/nes-gdp-event', 'event-write', CAST(strftime('%s','now') AS INTEGER) * 1000);
INSERT OR IGNORE INTO rbac_groups (id, domain, level, repo, github_team_slug, created_at) VALUES ('event:admin', 'event', 'admin', 'itio-co/nes-gdp-event', 'event-admin', CAST(strftime('%s','now') AS INTEGER) * 1000);
INSERT OR IGNORE INTO rbac_groups (id, domain, level, repo, github_team_slug, created_at) VALUES ('feature:read', 'feature', 'read', 'itio-co/nes-gdp-feature', 'feature-read', CAST(strftime('%s','now') AS INTEGER) * 1000);
INSERT OR IGNORE INTO rbac_groups (id, domain, level, repo, github_team_slug, created_at) VALUES ('feature:write', 'feature', 'write', 'itio-co/nes-gdp-feature', 'feature-write', CAST(strftime('%s','now') AS INTEGER) * 1000);
INSERT OR IGNORE INTO rbac_groups (id, domain, level, repo, github_team_slug, created_at) VALUES ('feature:admin', 'feature', 'admin', 'itio-co/nes-gdp-feature', 'feature-admin', CAST(strftime('%s','now') AS INTEGER) * 1000);
INSERT OR IGNORE INTO rbac_groups (id, domain, level, repo, github_team_slug, created_at) VALUES ('infra:read', 'infra', 'read', 'itio-co/nes-infra', 'infra-read', CAST(strftime('%s','now') AS INTEGER) * 1000);
INSERT OR IGNORE INTO rbac_groups (id, domain, level, repo, github_team_slug, created_at) VALUES ('infra:write', 'infra', 'write', 'itio-co/nes-infra', 'infra-write', CAST(strftime('%s','now') AS INTEGER) * 1000);
INSERT OR IGNORE INTO rbac_groups (id, domain, level, repo, github_team_slug, created_at) VALUES ('infra:admin', 'infra', 'admin', 'itio-co/nes-infra', 'infra-admin', CAST(strftime('%s','now') AS INTEGER) * 1000);


-- profile 0.1.0 (nes-profile-settings): profiles get their own D1 tables (owner decision Q5).
-- Apply at release. Additive and idempotent (CREATE ... IF NOT EXISTS). Nothing is stored in god_meta.
CREATE TABLE IF NOT EXISTS profiles (
  ns          TEXT NOT NULL,
  id          TEXT NOT NULL,
  profile_id  TEXT NOT NULL,
  label       TEXT,
  when_json   TEXT,                          -- JSON array of conditions, each { key: value }
  values_json TEXT NOT NULL,                 -- JSON object of field values ({} = only the hidden flag is stored)
  hidden      INTEGER NOT NULL DEFAULT 0,    -- 1 = default profile hidden by God
  is_added    INTEGER NOT NULL DEFAULT 0,    -- 1 = profile added by God (not a code default)
  updated_at  INTEGER NOT NULL,
  updated_by  TEXT,
  PRIMARY KEY (ns, id, profile_id)
);
CREATE TABLE IF NOT EXISTS profile_audit (
  seq        INTEGER PRIMARY KEY AUTOINCREMENT,
  id         TEXT NOT NULL UNIQUE,
  at         INTEGER NOT NULL,
  actor      TEXT NOT NULL,                  -- role + 8 id characters, never a token
  key        TEXT NOT NULL,                  -- ns:id:profileId
  action     TEXT NOT NULL,                  -- set | reset | remove | hide | restore | revert
  prev_json  TEXT,                           -- previous state { label?, when?, values, hidden? }; NULL = did not exist
  next_json  TEXT,                           -- new state; NULL = removed / back to code
  revert_of  TEXT
);

-- flow-editor (story nes-case01-flow): per-God unsaved drafts (per file) and ONE editor PR per God (all files). No GitHub token is stored.
-- src/modules/flow-editor/store.ts also creates these lazily (CREATE TABLE IF NOT EXISTS), so applying this file is optional.
CREATE TABLE IF NOT EXISTS flow_editor_drafts (
  player_id TEXT NOT NULL,
  file TEXT NOT NULL,          -- path inside games/never-ending-story, e.g. src/modules/event-01/case01.yaml
  event_id TEXT,               -- the case for case files, NULL for world files
  yaml TEXT NOT NULL,
  base TEXT NOT NULL,          -- main | pr | draft: where the draft started
  base_sha TEXT,               -- head commit of the God's PR when the draft started from that PR (round 5)
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, file)
);
CREATE TABLE IF NOT EXISTS flow_editor_prs (
  player_id TEXT NOT NULL PRIMARY KEY,
  login TEXT NOT NULL,         -- GitHub login that authored the PR
  number INTEGER NOT NULL,
  url TEXT NOT NULL,
  head_repo TEXT NOT NULL,     -- itio-co/Kido-Game-Hub, or the God's fork
  branch TEXT NOT NULL,
  state TEXT NOT NULL,         -- open | closed | merged (last known)
  draft INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
-- the text of the last commit the editor made to each file of that PR
CREATE TABLE IF NOT EXISTS flow_editor_pr_files (
  player_id TEXT NOT NULL,
  file TEXT NOT NULL,
  yaml TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, file)
);

-- round 5: one save at a time per God (lease; a crashed save frees it after 90 s)
CREATE TABLE IF NOT EXISTS flow_editor_locks (
  player_id TEXT NOT NULL PRIMARY KEY,
  token TEXT NOT NULL,
  until INTEGER NOT NULL
);

-- Quiz Dash decks & audit log (GAME-0012 §7.2, module quiz-dash 0.1.0).
-- Starter decks stay in code so the game works before this migration is applied.
CREATE TABLE IF NOT EXISTS quiz_dash_decks (
  id TEXT PRIMARY KEY,
  deck_json TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quiz_dash_deck_audit (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  deck_id TEXT NOT NULL,
  action TEXT NOT NULL,
  prev_json TEXT,
  next_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_quiz_dash_deck_audit_at ON quiz_dash_deck_audit (at DESC);

-- nes-challenge-room-code-6char (migration 035): short 6-character Challenge Room codes (/never/c/XXXXXX).
-- The Worker also creates this table on first use.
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

-- item-bag 0.1.0 (nes-item-bag, migration 037): shared consumable helper items. The Worker also creates these tables on first use.
CREATE TABLE IF NOT EXISTS consumable_ledger (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id     TEXT NOT NULL REFERENCES players(playerId),
  item_id       TEXT NOT NULL,               -- helper id from the item-bag catalog, e.g. 'hint-bulb'
  delta         INTEGER NOT NULL CHECK (delta <> 0),
  kind          TEXT NOT NULL CHECK (kind IN ('earn','spend')),
  reason        TEXT NOT NULL,               -- 'starter' | 'use' | 'god-grant' | free text from God
  game_id       TEXT,                        -- minigame that spent it, e.g. 'meawdoku'
  actor         TEXT NOT NULL DEFAULT 'server',
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  idem_key      TEXT NOT NULL UNIQUE,        -- 'starter:<item>:<player>' | 'spend:<player>:<client id>' | 'grant:<player>:<id>'
  created_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS consumable_ledger_player ON consumable_ledger (player_id, item_id, id);

CREATE TABLE IF NOT EXISTS player_consumables (
  player_id      TEXT NOT NULL REFERENCES players(playerId),
  item_id        TEXT NOT NULL,
  balance        INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  last_ledger_id INTEGER REFERENCES consumable_ledger(id),
  updated_at     INTEGER NOT NULL,
  PRIMARY KEY (player_id, item_id)
);

-- Migration 038: Season & fish collection (season 0.1.0). The Worker also creates these on first use.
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
