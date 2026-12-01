-- 0.8.3 policy tables (PBAC). Migration 012 is reserved for the books plan (NEG-69); do not use 012 here.
-- Seed policies are applied by ensurePolicyTables (god_meta seed_policies_v1) so a deploy before this SQL still works.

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
