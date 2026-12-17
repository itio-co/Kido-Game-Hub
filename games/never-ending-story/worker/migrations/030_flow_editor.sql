-- flow-editor (story nes-case01-flow): per-God unsaved drafts and editor PRs, per file. No GitHub token is stored.
-- src/modules/flow-editor/store.ts also creates these lazily (CREATE TABLE IF NOT EXISTS), so applying this file is optional.
CREATE TABLE IF NOT EXISTS flow_editor_drafts (
  player_id TEXT NOT NULL,
  file TEXT NOT NULL,          -- path inside games/never-ending-story, e.g. src/modules/event-01/case01.yaml
  event_id TEXT,               -- the case for case files, NULL for world files
  yaml TEXT NOT NULL,
  base TEXT NOT NULL,          -- main | pr | draft: where the draft started
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, file)
);
CREATE TABLE IF NOT EXISTS flow_editor_prs (
  player_id TEXT NOT NULL,
  file TEXT NOT NULL,
  login TEXT NOT NULL,         -- GitHub login that authored the PR
  number INTEGER NOT NULL,
  url TEXT NOT NULL,
  head_repo TEXT NOT NULL,     -- itio-co/Kido-Game-Hub, or the God's fork
  branch TEXT NOT NULL,
  state TEXT NOT NULL,         -- open | closed | merged (last known)
  draft INTEGER NOT NULL,
  yaml TEXT NOT NULL,          -- the text of the last commit the editor made
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, file)
);
