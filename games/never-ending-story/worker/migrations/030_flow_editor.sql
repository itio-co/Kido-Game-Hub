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
-- one editor PR per God, covering every file that God edits (owner decision 2026-12-17, round 4)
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
