-- 0.10.1 nes-pbac: GDP ids per repo (GAME-/EVENT-/FEATURE-NNNN), kind + legacy_id, PBAC groups, GitHub account links.
-- Apply to prod D1 at release ONLY (nes-ship path), right before deploying the Worker. Never applied from a feature branch.
--
-- IDEMPOTENT: every statement is IF NOT EXISTS / INSERT OR IGNORE / a remap that is the identity on already-new ids, so a second run
-- changes nothing. Re-running it right AFTER the deploy is recommended: it removes any GDP-NNNN row an old, still-warm Worker re-seeded
-- between the two steps (the new id row wins, comments and events are moved onto it).
-- If a run was cut off after DROP TABLE gdp_proposals but before the RENAME, finish with:  ALTER TABLE gdp_proposals_v2 RENAME TO gdp_proposals;
--
-- The Worker (src/modules/gdp/store.ts healGdpIds, src/lib/groupStore.ts ensureGroupTables) does the same on a cold start, so a missed run
-- is repaired by the first request; this file is the planned, audited path. Prod ids before: GDP-0001..0016 (legacyIds.json):
--   GAME-0001..0009 = GDP-0002,0003,0004,0005,0006,0007,0011,0015,0016
--   EVENT-0004,0005,0002 = GDP-0001,0008,0010   FEATURE-0001..0004 = GDP-0009,0012,0013,0014
--   (events in story order, t174u: EVENT-0001 visit grandma and EVENT-0003 Halloween are new, with no legacy id; the old event repo is
--   itio-co/nes-gdp-event-old. The first numbering was EVENT-0001,0002,0003 = GDP-0001,0008,0010: step 3b moves rows a run of that
--   first version wrote.)
-- The number is the pull-request number in the repo of that kind. itio-co/nes-infra is not a GDP repo: there is no INFRA kind; the
-- infra:* groups below exist only for a_god GitHub team access to nes-infra (team sync).

-- 0. The frozen old-id -> new-id map (also the lookup behind legacy GDP-NNNN ids).
CREATE TABLE IF NOT EXISTS gdp_legacy_ids (old_id TEXT PRIMARY KEY, new_id TEXT NOT NULL UNIQUE);
INSERT OR IGNORE INTO gdp_legacy_ids (old_id, new_id) VALUES
  ('GDP-0001', 'EVENT-0004'),
  ('GDP-0002', 'GAME-0001'),
  ('GDP-0003', 'GAME-0002'),
  ('GDP-0004', 'GAME-0003'),
  ('GDP-0005', 'GAME-0004'),
  ('GDP-0006', 'GAME-0005'),
  ('GDP-0007', 'GAME-0006'),
  ('GDP-0008', 'EVENT-0005'),
  ('GDP-0009', 'FEATURE-0001'),
  ('GDP-0010', 'EVENT-0002'),
  ('GDP-0011', 'GAME-0007'),
  ('GDP-0012', 'FEATURE-0002'),
  ('GDP-0013', 'FEATURE-0003'),
  ('GDP-0014', 'FEATURE-0004'),
  ('GDP-0015', 'GAME-0008'),
  ('GDP-0016', 'GAME-0009');

-- 0b. Renumbered events: if an earlier run wrote the first numbering, remember which rows to move (from_id, to_id, and the title as a
-- guard, so a later EVENT-0001/0002/0003 with another title is never touched), then correct the map. INSERT OR IGNORE keeps the first
-- computation, so a re-run never re-plans a move. Empty on a database that never saw the first numbering.
CREATE TABLE IF NOT EXISTS gdp_event_renumber (from_id TEXT PRIMARY KEY, to_id TEXT NOT NULL, title TEXT NOT NULL);
INSERT OR IGNORE INTO gdp_event_renumber (from_id, to_id, title)
SELECT l.new_id, c.new_id, p.title
FROM gdp_legacy_ids l
JOIN (SELECT 'GDP-0001' AS old_id, 'EVENT-0004' AS new_id UNION ALL SELECT 'GDP-0008', 'EVENT-0005' UNION ALL SELECT 'GDP-0010', 'EVENT-0002') c ON c.old_id = l.old_id
JOIN gdp_proposals p ON p.id = l.new_id
WHERE l.new_id <> c.new_id;
DELETE FROM gdp_legacy_ids WHERE (old_id = 'GDP-0001' AND new_id <> 'EVENT-0004') OR (old_id = 'GDP-0008' AND new_id <> 'EVENT-0005') OR (old_id = 'GDP-0010' AND new_id <> 'EVENT-0002');
INSERT OR IGNORE INTO gdp_legacy_ids (old_id, new_id) VALUES ('GDP-0001', 'EVENT-0004'), ('GDP-0008', 'EVENT-0005'), ('GDP-0010', 'EVENT-0002');

-- 1. gdp_proposals: rebuild with kind + legacy_id (SQLite cannot add a column idempotently).
CREATE TABLE IF NOT EXISTS gdp_proposals_v2 (
  id                   TEXT PRIMARY KEY,
  title                TEXT NOT NULL,
  status               TEXT NOT NULL DEFAULT 'proposed',
  type                 TEXT NOT NULL DEFAULT '',
  kind                 TEXT NOT NULL DEFAULT 'game',
  legacy_id            TEXT,
  superseded_by        TEXT,
  modules_json         TEXT NOT NULL DEFAULT '[]',
  gdd_modules_json     TEXT NOT NULL DEFAULT '[]',
  source_wish_ids_json TEXT NOT NULL DEFAULT '[]',
  target_version       TEXT,
  author               TEXT NOT NULL DEFAULT '',
  body                 TEXT NOT NULL DEFAULT '',
  created_at           INTEGER NOT NULL,
  updated_at           INTEGER NOT NULL,
  created_by           TEXT NOT NULL,
  updated_by           TEXT NOT NULL,
  seed_rev             INTEGER
);
-- kind comes from the NEW id's prefix; legacy_id is the map entry pointing at it. Rows with an already-new id sort first, so a stale
-- re-seeded GDP-NNNN never wins over the migrated row (INSERT OR IGNORE keeps the first).
INSERT OR IGNORE INTO gdp_proposals_v2 (id, title, status, type, kind, legacy_id, superseded_by, modules_json, gdd_modules_json, source_wish_ids_json, target_version, author, body, created_at, updated_at, created_by, updated_by, seed_rev)
SELECT n.nid, p.title, p.status, p.type,
  CASE WHEN n.nid LIKE 'EVENT-%' THEN 'event' WHEN n.nid LIKE 'FEATURE-%' THEN 'feature' ELSE 'game' END,
  (SELECT old_id FROM gdp_legacy_ids WHERE new_id = n.nid),
  COALESCE((SELECT new_id FROM gdp_legacy_ids WHERE old_id = p.superseded_by), p.superseded_by),
  p.modules_json, p.gdd_modules_json, p.source_wish_ids_json, p.target_version, p.author, p.body, p.created_at, p.updated_at, p.created_by, p.updated_by, p.seed_rev
FROM gdp_proposals p
JOIN (SELECT id, COALESCE((SELECT new_id FROM gdp_legacy_ids WHERE old_id = q.id), q.id) AS nid FROM gdp_proposals q) n ON n.id = p.id
ORDER BY (p.id LIKE 'GDP-%'), p.id;
DROP TABLE gdp_proposals;
ALTER TABLE gdp_proposals_v2 RENAME TO gdp_proposals;
CREATE INDEX IF NOT EXISTS gdp_proposals_status ON gdp_proposals (status, id);
CREATE INDEX IF NOT EXISTS gdp_proposals_kind ON gdp_proposals (kind, id);
CREATE INDEX IF NOT EXISTS gdp_proposals_legacy ON gdp_proposals (legacy_id);

-- 2. history and comments follow the new ids (an id that is not an old one is left alone, so a re-run is a no-op).
UPDATE gdp_events SET gdp_id = (SELECT new_id FROM gdp_legacy_ids WHERE old_id = gdp_events.gdp_id) WHERE gdp_id IN (SELECT old_id FROM gdp_legacy_ids);
UPDATE gdp_comments SET gdp_id = (SELECT new_id FROM gdp_legacy_ids WHERE old_id = gdp_comments.gdp_id) WHERE gdp_id IN (SELECT old_id FROM gdp_legacy_ids);

-- 3. PBAC groups, GitHub links. The catalog rows mirror src/lib/groups.ts (12 groups, 4 domains x read/write/admin).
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

-- 3b. Move rows from the first event numbering (plan in step 0b). Two steps through REMAP- ids because the numbers overlap
-- (EVENT-0003 -> EVENT-0002 while EVENT-0002 -> EVENT-0005). Order matters for a cut-off re-run: proposals first (title-guarded),
-- references only while their REMAP- proposal exists, then the proposals' final ids, then the references' final ids. A target id that
-- already exists makes the UPDATE fail (primary key) instead of merging two GDPs: check before re-running.
UPDATE gdp_proposals SET id = 'REMAP-' || id WHERE EXISTS (SELECT 1 FROM gdp_event_renumber r WHERE r.from_id = gdp_proposals.id AND r.title = gdp_proposals.title);
UPDATE gdp_proposals SET superseded_by = 'REMAP-' || superseded_by WHERE superseded_by IN (SELECT r.from_id FROM gdp_event_renumber r JOIN gdp_proposals p ON p.id = 'REMAP-' || r.from_id);
UPDATE gdp_events SET gdp_id = 'REMAP-' || gdp_id WHERE gdp_id IN (SELECT r.from_id FROM gdp_event_renumber r JOIN gdp_proposals p ON p.id = 'REMAP-' || r.from_id);
UPDATE gdp_comments SET gdp_id = 'REMAP-' || gdp_id WHERE gdp_id IN (SELECT r.from_id FROM gdp_event_renumber r JOIN gdp_proposals p ON p.id = 'REMAP-' || r.from_id);
UPDATE OR IGNORE player_groups SET scope = 'gdp:REMAP-' || substr(scope, 5) WHERE scope IN (SELECT 'gdp:' || r.from_id FROM gdp_event_renumber r JOIN gdp_proposals p ON p.id = 'REMAP-' || r.from_id);
UPDATE gdp_proposals SET id = (SELECT r.to_id FROM gdp_event_renumber r WHERE 'REMAP-' || r.from_id = gdp_proposals.id) WHERE id IN (SELECT 'REMAP-' || from_id FROM gdp_event_renumber);
UPDATE gdp_proposals SET superseded_by = (SELECT r.to_id FROM gdp_event_renumber r WHERE 'REMAP-' || r.from_id = gdp_proposals.superseded_by) WHERE superseded_by IN (SELECT 'REMAP-' || from_id FROM gdp_event_renumber);
UPDATE gdp_events SET gdp_id = (SELECT r.to_id FROM gdp_event_renumber r WHERE 'REMAP-' || r.from_id = gdp_events.gdp_id) WHERE gdp_id IN (SELECT 'REMAP-' || from_id FROM gdp_event_renumber);
UPDATE gdp_comments SET gdp_id = (SELECT r.to_id FROM gdp_event_renumber r WHERE 'REMAP-' || r.from_id = gdp_comments.gdp_id) WHERE gdp_id IN (SELECT 'REMAP-' || from_id FROM gdp_event_renumber);
UPDATE OR IGNORE player_groups SET scope = 'gdp:' || (SELECT r.to_id FROM gdp_event_renumber r WHERE 'gdp:REMAP-' || r.from_id = player_groups.scope) WHERE scope IN (SELECT 'gdp:REMAP-' || from_id FROM gdp_event_renumber);
UPDATE gdp_proposals SET kind = 'event', legacy_id = (SELECT old_id FROM gdp_legacy_ids WHERE new_id = gdp_proposals.id) WHERE id IN (SELECT to_id FROM gdp_event_renumber);
-- gdp_event_renumber is kept (3 rows at most): the title guard makes it inert after the move, and keeping it keeps re-runs safe.

-- 4. Seed policies (group allows per domain, the god GDP read limited to game + feature) are inserted by the Worker on its first request
-- (seed flag god_meta.seed_policies_groups_v1, src/lib/policyStore.ts), exactly like every earlier policy seed. Nothing to do here.
