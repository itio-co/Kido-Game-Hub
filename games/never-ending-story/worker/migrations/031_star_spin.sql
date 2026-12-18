-- Migration 031: Star Spin (GAME-0013) tables for presets, slices, party share links, prize spin log, quota and God audit.
-- Apply at release with: wrangler d1 migrations apply ...

CREATE TABLE IF NOT EXISTS wheel_presets (
  id              TEXT PRIMARY KEY,
  owner_player_id TEXT REFERENCES players(playerId),   -- NULL = God/system preset; non-NULL = player's own party wheel
  title_th        TEXT NOT NULL,
  title_en        TEXT NOT NULL DEFAULT '',
  kind            TEXT NOT NULL CHECK (kind IN ('prize','party')),
  theme           TEXT NOT NULL DEFAULT 'storybook',
  profile_id      TEXT,
  event_tag       TEXT,
  active          INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  starts_at       INTEGER,
  ends_at         INTEGER,
  quota_mode      TEXT NOT NULL DEFAULT 'unlimited' CHECK (quota_mode IN ('daily','perEvent','ticket','unlimited')),
  quota_limit     INTEGER NOT NULL DEFAULT 1 CHECK (quota_limit >= 0),
  cooldown_sec    INTEGER NOT NULL DEFAULT 0 CHECK (cooldown_sec >= 0),
  updated_by      TEXT,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS wheel_presets_owner ON wheel_presets (owner_player_id, kind);
CREATE INDEX IF NOT EXISTS wheel_presets_active ON wheel_presets (active, kind);

CREATE TABLE IF NOT EXISTS wheel_slices (
  id              TEXT PRIMARY KEY,
  preset_id       TEXT NOT NULL REFERENCES wheel_presets(id) ON DELETE CASCADE,
  ordinal         INTEGER NOT NULL CHECK (ordinal >= 0),
  label           TEXT NOT NULL,
  color           TEXT NOT NULL DEFAULT '#f6c453',
  icon            TEXT NOT NULL DEFAULT '',
  outcome_type    TEXT NOT NULL DEFAULT 'text' CHECK (outcome_type IN ('star','item','streak_coin','free_spin','nothing','text')),
  outcome_value   TEXT NOT NULL DEFAULT '',
  weight          INTEGER NOT NULL DEFAULT 1 CHECK (weight > 0),
  stock           INTEGER CHECK (stock IS NULL OR stock >= 0),
  stock_remaining INTEGER CHECK (stock_remaining IS NULL OR stock_remaining >= 0)
);
CREATE INDEX IF NOT EXISTS wheel_slices_preset ON wheel_slices (preset_id, ordinal);

CREATE TABLE IF NOT EXISTS wheel_share_links (
  code            TEXT PRIMARY KEY,
  preset_id       TEXT NOT NULL REFERENCES wheel_presets(id) ON DELETE CASCADE,
  owner_player_id TEXT NOT NULL REFERENCES players(playerId),
  active          INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at      INTEGER NOT NULL,
  revoked_at      INTEGER
);
CREATE INDEX IF NOT EXISTS wheel_share_links_preset ON wheel_share_links (preset_id, active);

CREATE TABLE IF NOT EXISTS wheel_spins (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id        TEXT NOT NULL REFERENCES players(playerId),
  preset_id        TEXT NOT NULL,
  slice_id         TEXT NOT NULL,
  slice_ordinal    INTEGER NOT NULL,
  slice_label      TEXT NOT NULL,
  outcome_type     TEXT NOT NULL,
  outcome_value    TEXT NOT NULL DEFAULT '',
  stars_granted    INTEGER NOT NULL DEFAULT 0 CHECK (stars_granted >= 0),
  star_balance     INTEGER,
  item_entitlement TEXT,
  request_id       TEXT NOT NULL UNIQUE,
  shown_at         INTEGER,
  created_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS wheel_spins_player ON wheel_spins (player_id, created_at);
CREATE INDEX IF NOT EXISTS wheel_spins_preset ON wheel_spins (preset_id, created_at);

CREATE TABLE IF NOT EXISTS wheel_quota (
  player_id     TEXT NOT NULL REFERENCES players(playerId),
  preset_id     TEXT NOT NULL,
  period_key    TEXT NOT NULL,   -- 'YYYY-MM-DD' (Bangkok) for daily, event_tag/'default' for perEvent, 'ticket' for ticket
  used_count    INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  bonus_spins   INTEGER NOT NULL DEFAULT 0 CHECK (bonus_spins >= 0),
  tickets       INTEGER NOT NULL DEFAULT 0 CHECK (tickets >= 0),
  last_spin_at  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (player_id, preset_id, period_key)
);

CREATE TABLE IF NOT EXISTS wheel_audit (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  actor       TEXT NOT NULL,
  action      TEXT NOT NULL CHECK (action IN ('create','update','delete','toggle','copy')),
  preset_id   TEXT NOT NULL,
  before_json TEXT,
  after_json  TEXT,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS wheel_audit_preset ON wheel_audit (preset_id, created_at);
