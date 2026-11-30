-- 0.8.1 role grant audit and seed metadata. Idempotent. The Worker also creates these on first use (ensureTables).
-- The appointment of player prefix 1eebd11c as super_god is applied by the Worker (ensureSeedSuperGod),
-- not by this file. If the prefix matches nobody or more than one player, the Worker skips it and does not retry.
-- Numbered 011 because 010_wish_status.sql already shipped in this branch.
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
  actor_id   TEXT NOT NULL,
  via        TEXT NOT NULL,
  reason     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS god_role_audit_at ON god_role_audit (at DESC, id DESC);
