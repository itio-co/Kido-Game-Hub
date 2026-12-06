-- 0.9.0 gdp module 1.0.0: Game Design Proposals (GDP-0001 …). Apply to prod D1 only at release.
-- Idempotent. The Worker also creates these on first /api/god/gdp request (src/modules/gdp/store.ts) and seeds
-- seeds.generated.ts rows there (compiled from itio-co/nes-gdp); this SQL creates the empty tables only. Policy seed pol_seed_god_gdp for god
-- (gdp:read + gdp:comment) is applied by ensurePolicyTables (god_meta seed_policies_gdp_v1), not here.
CREATE TABLE IF NOT EXISTS gdp_proposals (
  id                   TEXT PRIMARY KEY,           -- GDP-0001
  title                TEXT NOT NULL,
  status               TEXT NOT NULL DEFAULT 'proposed', -- proposed | accepted | rejected | implemented | superseded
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
