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
