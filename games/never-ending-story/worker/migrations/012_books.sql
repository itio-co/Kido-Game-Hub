-- 0.8.8 Books library (module books 2.0.0). Idempotent (CREATE ... IF NOT EXISTS); the same text is in worker/schema.sql.
-- Evidence style (see the gamification design): real foreign keys, no CASCADE, player_id (current owner, changes only on a
-- LINE merge) + origin_player_id (who created the row, never changes). player_book_events is append-only: only player_id
-- may change (LINE merge); every other UPDATE and every DELETE aborts.

-- Google Books volume metadata (a refreshable cache, one row per volume). No cover bytes, only the https thumbnail URL.
CREATE TABLE IF NOT EXISTS books_catalog (
  volume_id       TEXT PRIMARY KEY,                    -- Google volumeId, e.g. t8DWEAAAQBAJ
  title           TEXT NOT NULL,
  subtitle        TEXT,
  authors_json    TEXT NOT NULL DEFAULT '[]',
  published       TEXT,
  language        TEXT,
  page_count      INTEGER,
  categories_json TEXT NOT NULL DEFAULT '[]',
  isbn13          TEXT,
  cover_url       TEXT,
  maturity        TEXT NOT NULL,                       -- NOT_MATURE | MATURE (Google's own flag)
  info_link       TEXT NOT NULL,                       -- https://books.google.com/books?id=<volume_id>
  fetched_at      INTEGER NOT NULL,
  fetch_call_id   INTEGER REFERENCES books_api_calls(id),
  snapshot_sha256 TEXT NOT NULL
);

-- Every search request and every upstream Google call: rate limits, the daily quota budget, and evidence.
-- The raw query is never stored (children's typing), only its SHA-256.
CREATE TABLE IF NOT EXISTS books_api_calls (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id  TEXT REFERENCES players(playerId),
  kind       TEXT NOT NULL CHECK (kind IN ('search', 'volume')),
  upstream   INTEGER NOT NULL DEFAULT 0,               -- 1 = Google was called (counts against the project quota)
  q_sha256   TEXT,
  ip_prefix  TEXT,
  status     INTEGER NOT NULL,
  ms         INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS books_api_calls_player ON books_api_calls (player_id, created_at);
CREATE INDEX IF NOT EXISTS books_api_calls_ip ON books_api_calls (ip_prefix, created_at);
CREATE INDEX IF NOT EXISTS books_api_calls_upstream ON books_api_calls (upstream, created_at);

-- Kid-safety blocklist (volumes hidden from search and refused on add). Written by God tools later.
CREATE TABLE IF NOT EXISTS books_blocklist (
  volume_id  TEXT PRIMARY KEY,
  reason     TEXT NOT NULL,
  by_actor   TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- The player's library. id is the client-made id (works offline; ops are idempotent upserts).
CREATE TABLE IF NOT EXISTS player_books (
  id               TEXT PRIMARY KEY,
  player_id        TEXT NOT NULL REFERENCES players(playerId),
  origin_player_id TEXT NOT NULL,
  volume_id        TEXT REFERENCES books_catalog(volume_id),   -- NULL for a book typed by hand or from the old Book Mark
  manual_title     TEXT,
  manual_author    TEXT,
  status           TEXT NOT NULL CHECK (status IN ('want', 'reading', 'finished')),
  percent          INTEGER CHECK (percent IS NULL OR (percent BETWEEN 0 AND 100)),
  page             INTEGER CHECK (page IS NULL OR page >= 1),
  total_pages      INTEGER CHECK (total_pages IS NULL OR total_pages >= 1),
  source           TEXT NOT NULL CHECK (source IN ('search', 'manual', 'legacy')),
  added_at         INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  finished_at      INTEGER,
  removed_at       INTEGER,                                    -- soft delete
  merged_into      TEXT REFERENCES player_books(id),           -- LINE merge folded this row into another
  CHECK (volume_id IS NOT NULL OR manual_title IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS player_books_player ON player_books (player_id, removed_at);
CREATE UNIQUE INDEX IF NOT EXISTS player_books_one_volume ON player_books (player_id, volume_id)
  WHERE volume_id IS NOT NULL AND removed_at IS NULL;

-- NES-native shelves ("collections") the child makes, e.g. "การ์ตูน" or "ของขวัญวันเกิด".
CREATE TABLE IF NOT EXISTS book_collections (
  id               TEXT PRIMARY KEY,
  player_id        TEXT NOT NULL REFERENCES players(playerId),
  origin_player_id TEXT NOT NULL,
  name             TEXT NOT NULL,
  preset           TEXT,                                       -- old Book Mark category key (fiction, comics, ...)
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  removed_at       INTEGER
);
CREATE INDEX IF NOT EXISTS book_collections_player ON book_collections (player_id, removed_at);

-- Which book is on which shelf (current state; the history is in player_book_events).
CREATE TABLE IF NOT EXISTS book_collection_items (
  collection_id  TEXT NOT NULL REFERENCES book_collections(id),
  player_book_id TEXT NOT NULL REFERENCES player_books(id),
  added_at       INTEGER NOT NULL,
  removed_at     INTEGER,
  PRIMARY KEY (collection_id, player_book_id)
);
CREATE INDEX IF NOT EXISTS book_collection_items_book ON book_collection_items (player_book_id);

-- Append-only reading log: the evidence later reading badges point at.
CREATE TABLE IF NOT EXISTS player_book_events (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id        TEXT NOT NULL REFERENCES players(playerId),
  origin_player_id TEXT NOT NULL,
  player_book_id   TEXT REFERENCES player_books(id),
  collection_id    TEXT REFERENCES book_collections(id),
  kind             TEXT NOT NULL CHECK (kind IN ('added', 'status', 'progress', 'edited', 'removed', 'restored',
                     'collection_created', 'collection_renamed', 'collection_removed', 'shelved', 'unshelved', 'merged')),
  from_json        TEXT,
  to_json          TEXT NOT NULL,
  source           TEXT NOT NULL CHECK (source IN ('client', 'legacy', 'merge')),
  client_op_id     TEXT,
  created_at       INTEGER NOT NULL,
  CHECK (player_book_id IS NOT NULL OR collection_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS player_book_events_op ON player_book_events (origin_player_id, client_op_id, kind, player_book_id, collection_id)
  WHERE client_op_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS player_book_events_book ON player_book_events (player_book_id, id);
CREATE INDEX IF NOT EXISTS player_book_events_player ON player_book_events (player_id, id);

CREATE TRIGGER IF NOT EXISTS player_book_events_no_delete BEFORE DELETE ON player_book_events
BEGIN SELECT RAISE(ABORT, 'player_book_events is append-only'); END;
CREATE TRIGGER IF NOT EXISTS player_book_events_no_update BEFORE UPDATE ON player_book_events
WHEN NEW.id IS NOT OLD.id OR NEW.origin_player_id IS NOT OLD.origin_player_id OR NEW.player_book_id IS NOT OLD.player_book_id
  OR NEW.collection_id IS NOT OLD.collection_id OR NEW.kind IS NOT OLD.kind OR NEW.from_json IS NOT OLD.from_json
  OR NEW.to_json IS NOT OLD.to_json OR NEW.source IS NOT OLD.source OR NEW.client_op_id IS NOT OLD.client_op_id
  OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'player_book_events is append-only (only player_id may move on a LINE merge)'); END;
