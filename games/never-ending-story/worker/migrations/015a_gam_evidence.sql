-- 0.8.8 gamification evidence schema (approved design: /workspace docs SCHEMA.md, t687u-t689u + 3 Dec approval).
-- Idempotent: every statement is IF NOT EXISTS, so a second run changes nothing. Run BEFORE deploying the Worker.
-- D1 enforces foreign keys on every statement (= PRAGMA foreign_keys = ON). No ON DELETE CASCADE anywhere:
-- evidence can only be removed by the audited erase-player path. The runs void columns are in 015b_gam_runs_void.sql.
-- Tables: gam_definitions, gam_audit, streak_days, gam_events, counter_deltas, player_counters, player_achievements,
-- achievement_evidence, achievement_reversals, player_badges, rewards, reward_redemptions, redemption_status_log,
-- coin_ledger, player_wallet.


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
  UNIQUE (origin_player_id, achievement_id, tier, period_key)
);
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
