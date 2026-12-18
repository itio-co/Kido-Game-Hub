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
